// API client for auth and core-api (T060). Paths and bodies are typed from the generated
// contract types (packages/contracts/generated/ts/api.d.ts). The access token lives in memory
// only; the refresh token is the httpOnly cookie set by auth (spec 03 section 11).
//
// 401 rule (spec 06 section 2): refresh once, retry once, then report the session as expired.
import type { paths } from '../../../../../packages/contracts/generated/ts/api';
import { words } from '../ui/words';

export type ApiPath = keyof paths & string;
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

type Op<P extends ApiPath, M extends Method> = M extends keyof paths[P] ? NonNullable<paths[P][M]> : never;
type JsonBody<O> = O extends { requestBody?: { content: { 'application/json': infer B } } } ? B : never;
type Ok<O> = O extends { responses: infer R }
  ? R extends { 200: { content: { 'application/json': infer T } } }
    ? T
    : R extends { 201: { content: { 'application/json': infer T } } }
      ? T
      : void
  : never;

export type ApiResult<P extends ApiPath, M extends Method> = Ok<Op<P, M>>;
export type ApiBody<P extends ApiPath, M extends Method> = JsonBody<Op<P, M>>;

export type Service = 'auth' | 'core';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
// A trailing slash is dropped, so VITE_AUTH_URL=/ means "this site": hosted, the web host
// forwards auth's paths to it so the refresh cookie stays first-party (vite.config.ts).
const baseUrl = (v: string | undefined, fallback: string) => (v ? v.replace(/\/+$/, '') : fallback);
export const BASE_URL: Record<Service, string> = {
  auth: baseUrl(env.VITE_AUTH_URL, 'http://localhost:4001'),
  core: baseUrl(env.VITE_CORE_URL, 'http://localhost:4002'),
};

// Which service answers a path (contract x-servers). Everything not listed is core-api.
const AUTH_PREFIXES = ['/auth/', '/users', '/me/availability', '/sso/', '/service/', '/.well-known/'];
export function serviceFor(path: string): Service {
  return AUTH_PREFIXES.some((p) => path === p.replace(/\/$/, '') || path.startsWith(p)) ? 'auth' : 'core';
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
    readonly requestId?: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
export const setAccessToken = (t: string | null) => {
  accessToken = t;
};
export const getAccessToken = () => accessToken;

type Listener = () => void;
const expiredListeners = new Set<Listener>();
export function onSessionExpired(l: Listener): () => void {
  expiredListeners.add(l);
  return () => expiredListeners.delete(l);
}

// Requests still waiting after SLOW_MS. A free host that went to sleep takes up to a minute to
// answer the first request, and pages showed only a spinner meanwhile; the app shows a notice
// while this is above zero (SlowServerNotice).
export const SLOW_MS = 5_000;
let slowCount = 0;
const slowListeners = new Set<(slow: boolean) => void>();
export function onSlowChange(l: (slow: boolean) => void): () => void {
  slowListeners.add(l);
  return () => slowListeners.delete(l);
}
async function watched<T>(work: Promise<T>): Promise<T> {
  let slow = false;
  const timer = setTimeout(() => {
    slow = true;
    if (++slowCount === 1) for (const l of slowListeners) l(true);
  }, SLOW_MS);
  try {
    return await work;
  } finally {
    clearTimeout(timer);
    if (slow && --slowCount === 0) for (const l of slowListeners) l(false);
  }
}

let refreshing: Promise<boolean> | null = null;

// One refresh at a time: parallel 401s wait for the same attempt.
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await watched(
        fetch(`${BASE_URL.auth}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        }),
      );
      if (!res.ok) return false;
      const body = (await res.json()) as { accessToken?: string };
      if (!body.accessToken) return false;
      setAccessToken(body.accessToken);
      return true;
    } catch {
      return false;
    } finally {
      queueMicrotask(() => {
        refreshing = null;
      });
    }
  })();
  return refreshing;
}

async function toError(res: Response): Promise<ApiError> {
  let body: { error?: { code?: string; message?: string; fields?: Record<string, string>; requestId?: string; retryAfterSeconds?: number } } = {};
  try {
    body = await res.json();
  } catch {
    // no JSON body
  }
  const e = body.error ?? {};
  // A proxy or host answering for a stopped server sends no error body.
  if (!body.error && res.status >= 502) return new ApiError(res.status, 'UNAVAILABLE', OFFLINE_MESSAGE);
  return new ApiError(res.status, e.code ?? 'INTERNAL', readable(e.message, e.fields), e.fields ?? {}, e.requestId, e.retryAfterSeconds);
}

// "Invalid request" says nothing a person can fix. Pages show only the message, so when the server
// names fields, say the first one: "Standard processing days: Enter 1 or more".
const GENERIC = new Set(['Invalid request', 'Invalid input', 'Validation failed']);
export function readable(message: string | undefined, fields: Record<string, string> | undefined): string {
  const first = Object.entries(fields ?? {})[0];
  if ((!message || GENERIC.has(message)) && first) {
    const [name, text] = first;
    const field = name === '_' ? '' : words(name.split('.').pop() ?? name);
    return field ? `${field}: ${text}` : text;
  }
  return message ?? 'Something went wrong';
}

/** A network failure (server down, no connection) as an ApiError with status 0. An abort stays an abort. */
async function reach(call: () => Promise<Response>): Promise<Response> {
  try {
    return await watched(call());
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK', OFFLINE_MESSAGE);
  }
}

export interface RequestOptions {
  body?: unknown;
  // Login, register and refresh must not trigger the refresh-and-retry rule.
  skipRefresh?: boolean;
  signal?: AbortSignal;
}

/** Shown when the server cannot be reached at all, so pages say more than "Something went wrong". */
export const OFFLINE_MESSAGE = "We couldn't reach the server. Check your connection and try again.";

export async function api<P extends ApiPath, M extends Method>(
  method: M,
  path: P | string,
  opts: RequestOptions & { body?: ApiBody<P, M> | unknown } = {},
): Promise<ApiResult<P, M>> {
  const send = () =>
    reach(() => fetch(`${BASE_URL[serviceFor(path)]}${path}`, {
      method: method.toUpperCase(),
      credentials: 'include',
      signal: opts.signal,
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    }));

  let res = await send();
  if (res.status === 401 && !opts.skipRefresh) {
    if (await refreshSession()) res = await send();
    if (res.status === 401) {
      setAccessToken(null);
      for (const l of expiredListeners) l();
    }
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as ApiResult<P, M>;
  return (await res.json()) as ApiResult<P, M>;
}
