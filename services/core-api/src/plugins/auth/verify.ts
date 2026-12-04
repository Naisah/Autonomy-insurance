import { verify } from 'node:crypto';

export interface TokenClaims {
  sub: string;
  aud: string | string[];
  iss: string;
  iat?: number;
  exp: number;
  role?: string;
  sid?: string;
  scope?: string;
}

export type KeyLookup = (kid: string) => Promise<import('node:crypto').KeyObject | null>;

export interface VerifyOptions {
  audience: string;
  issuer: string;
  now?: () => number;
}

/** RS256 only. Checks signature, kid, issuer, audience and expiry. Returns null on any failure. */
export async function verifyToken(token: string, getKey: KeyLookup, o: VerifyOptions): Promise<TokenClaims | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  let header: { alg?: string; kid?: string };
  let claims: Partial<TokenClaims>;
  try {
    header = JSON.parse(Buffer.from(h, 'base64url').toString());
    claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const key = await getKey(header.kid);
  if (!key) return null;
  if (!verify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'))) return null;
  if (typeof claims.sub !== 'string' || claims.iss !== o.issuer) return null;
  const aud = claims.aud;
  const audOk = Array.isArray(aud) ? aud.includes(o.audience) : aud === o.audience;
  if (!audOk) return null;
  const nowMs = (o.now ?? Date.now)();
  if (typeof claims.exp !== 'number' || claims.exp * 1000 <= nowMs) return null;
  return claims as TokenClaims;
}
