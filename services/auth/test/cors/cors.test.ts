import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';

let app: FastifyInstance;

describe('CORS for the web origin', () => {
  beforeAll(async () => {
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    app = await buildApp();
  });
  afterAll(async () => {
    await app.close();
    delete process.env.CORS_ORIGIN;
  });

  it('answers the preflight for the configured origin with credentials allowed', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/auth/refresh',
      headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'POST' },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('adds the headers to a normal response from another module', async () => {
    const res = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'http://localhost:5173' } });
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('sends nothing to any other origin', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/auth/refresh',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.statusCode).not.toBe(204);
  });
});
