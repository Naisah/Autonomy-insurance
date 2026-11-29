import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, verify, type JsonWebKey } from 'node:crypto';

// The login module signs with AUTH_JWT_PRIVATE_KEY (read lazily on first sign). When it is not set
// (dev and tests) this module runs first at start-up, generates one key and publishes it through
// that same variable, so the JWKS always matches the key that signs. Production sets the variable.
function privatePem(): string {
  const raw = process.env.AUTH_JWT_PRIVATE_KEY;
  if (raw) return raw.replace(/\\n/g, '\n');
  const pem = generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
  process.env.AUTH_JWT_PRIVATE_KEY = pem;
  return pem;
}

const publicKey = createPublicKey(createPrivateKey(privatePem()));
// Same kid rule as the login module: first 16 chars of the SHA-256 of the SPKI DER, base64url.
const kid = createHash('sha256')
  .update(publicKey.export({ type: 'spki', format: 'der' }))
  .digest('base64url')
  .slice(0, 16);

export function jwks(): { keys: (JsonWebKey & { kid: string; use: string; alg: string })[] } {
  return { keys: [{ ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' }] };
}

export interface VerifiedClaims {
  sub: string;
  role: string;
  sid: string;
  aud: string;
  iss: string;
  iat: number;
  exp: number;
}

const AUDIENCES = new Set(['core-api', 'rewards-api']);

// Offline check: signature, algorithm, kid, issuer, audience and expiry. Returns null on any failure.
export function verifyAccessToken(token: string, now = new Date()): VerifiedClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  try {
    const header = JSON.parse(Buffer.from(h, 'base64url').toString()) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || header.kid !== kid) return null;
    if (!verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, 'base64url'))) return null;
    const c = JSON.parse(Buffer.from(p, 'base64url').toString()) as Partial<VerifiedClaims>;
    if (typeof c.sub !== 'string' || typeof c.sid !== 'string' || typeof c.role !== 'string') return null;
    if (typeof c.aud !== 'string' || !AUDIENCES.has(c.aud)) return null;
    if (c.iss !== (process.env.AUTH_ISSUER ?? 'autonomy-auth')) return null;
    if (typeof c.exp !== 'number' || c.exp * 1000 <= now.getTime()) return null;
    return c as VerifiedClaims;
  } catch {
    return null;
  }
}
