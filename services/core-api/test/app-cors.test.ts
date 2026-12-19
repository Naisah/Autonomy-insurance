// Preflight and CORS headers from the root _cors module.
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

const ORIGIN = 'http://localhost:5173';

describe('core-api CORS', () => {
  const prev = process.env.CORS_ORIGIN;
  afterEach(() => {
    process.env.CORS_ORIGIN = prev;
  });

  it('answers a preflight from the web origin on a route that needs a token', async () => {
    process.env.CORS_ORIGIN = ORIGIN;
    const app = await buildApp();
    const res = await app.inject({ method: 'OPTIONS', url: '/conversations', headers: { origin: ORIGIN, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(String(res.headers['access-control-allow-headers'])).toContain('authorization');
    await app.close();
  });

  it('gives no CORS headers to another origin', async () => {
    process.env.CORS_ORIGIN = ORIGIN;
    const app = await buildApp();
    const res = await app.inject({ method: 'OPTIONS', url: '/conversations', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' } });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    await app.close();
  });
});
