import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from 'node:crypto';

export const SERVICE_TTL_SECONDS = 15 * 60;

let key: { priv: KeyObject; kid: string } | undefined;

// Same key and kid rule as the login and jwks modules (AUTH_JWT_PRIVATE_KEY), so the JWKS
// verifies service tokens too. Without the variable a key is generated and published through it.
function signingKey(): { priv: KeyObject; kid: string } {
  if (key) return key;
  let pem = process.env.AUTH_JWT_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!pem) {
    pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    process.env.AUTH_JWT_PRIVATE_KEY = pem;
  }
  const priv = createPrivateKey(pem);
  const der = createPublicKey(priv).export({ type: 'spki', format: 'der' });
  key = { priv, kid: createHash('sha256').update(der).digest('base64url').slice(0, 16) };
  return key;
}

const b64 = (v: object): string => Buffer.from(JSON.stringify(v)).toString('base64url');

// No `role` and no `sid`: user routes require both, so a service token cannot pass them.
export function signServiceToken(a: { id: string; audience: string; scopes: string[] }, now = new Date()): string {
  const k = signingKey();
  const iat = Math.floor(now.getTime() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT', kid: k.kid });
  const body = b64({
    sub: a.id,
    aud: a.audience,
    scope: a.scopes.join(' '),
    iss: process.env.AUTH_ISSUER ?? 'autonomy-auth',
    iat,
    exp: iat + SERVICE_TTL_SECONDS,
  });
  const sig = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), k.priv).toString('base64url');
  return `${head}.${body}.${sig}`;
}

// Checks a service token that auth itself issued, for auth's own internal routes: signature,
// kid, issuer, expiry, the audience 'auth' and one required scope. A user token has a `sid`
// and a `role`, so it is refused here. Returns the service account id, or null.
export function verifyServiceToken(token: string, scope: string, now = new Date()): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  try {
    const k = signingKey();
    const header = JSON.parse(Buffer.from(h, 'base64url').toString()) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || header.kid !== k.kid) return null;
    if (!verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey(k.priv), Buffer.from(s, 'base64url'))) return null;
    const c = JSON.parse(Buffer.from(p, 'base64url').toString()) as Record<string, unknown>;
    if ('sid' in c || 'role' in c) return null;
    if (c.aud !== 'auth') return null;
    if (c.iss !== (process.env.AUTH_ISSUER ?? 'autonomy-auth')) return null;
    if (typeof c.exp !== 'number' || c.exp * 1000 <= now.getTime()) return null;
    if (typeof c.scope !== 'string' || !c.scope.split(' ').includes(scope)) return null;
    return typeof c.sub === 'string' ? c.sub : null;
  } catch {
    return null;
  }
}
