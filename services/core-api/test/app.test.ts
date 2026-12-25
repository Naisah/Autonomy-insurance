import { describe, it, expect } from 'vitest';
import { fileURLToPath } from 'node:url';
import { io as client } from 'socket.io-client';
import { buildApp } from '../src/app.js';

const fixtures = fileURLToPath(new URL('./fixtures-modules', import.meta.url));

describe('core-api scaffold', () => {
  it('GET /health returns ok with a request id', async () => {
    const app = await buildApp();
    const res = await app.inject('/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', service: 'core-api' });
    expect(res.headers['x-request-id']).toBeTruthy();
    await app.close();
  });

  it('serves a module folder with no shared-file edit', async () => {
    const app = await buildApp({ modulesDir: fixtures });
    const res = await app.inject('/probe');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ probe: true });
    await app.close();
  });

  it('unknown route returns the Error shape with a request id', async () => {
    const app = await buildApp();
    const res = await app.inject({ url: '/nope', headers: { 'x-request-id': 'abc-123' } });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route not found', requestId: 'abc-123' },
    });
    expect(res.headers['x-request-id']).toBe('abc-123');
    await app.close();
  });

  // Guards the bug where a bad value came back as only "Invalid request", with no field, so the
  // admin settings page could not say which number was wrong.
  it('a validation error names each field in plain words', async () => {
    const { z } = await import('zod');
    const app = await buildApp();
    app.put('/v', async (req) => z.object({ days: z.number().int().min(1).max(60), name: z.string().max(5) }).parse(req.body));
    const res = await app.inject({ method: 'PUT', url: '/v', payload: { days: 2.5, name: 'toolong' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatchObject({ code: 'VALIDATION', message: 'Invalid request', fields: { days: 'Enter a whole number', name: 'Use 5 characters or fewer' } });
    const low = await app.inject({ method: 'PUT', url: '/v', payload: { days: 0, name: 'ok' } });
    expect(low.json().error.fields).toEqual({ days: 'Enter 1 or more' });
    await app.close();
  });

  it('maps Fastify 401/403/404/429 errors to their own codes', async () => {
    const app = await buildApp();
    app.get('/e/:s', async (req) => {
      const s = Number((req.params as { s: string }).s);
      throw Object.assign(new Error('x'), { statusCode: s });
    });
    const want: Record<number, string> = { 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 429: 'RATE_LIMITED' };
    for (const [s, code] of Object.entries(want)) {
      const res = await app.inject(`/e/${s}`);
      expect(res.statusCode).toBe(Number(s));
      expect(res.json().error.code).toBe(code);
    }
    await app.close();
  });

  it('Socket.IO plugin loads and accepts a connection (no chat module loaded)', async () => {
    const app = await buildApp({ modulesDir: fixtures });
    await app.listen({ port: 0, host: '127.0.0.1' });
    expect(app.io).toBeDefined();
    const port = (app.server.address() as { port: number }).port;
    const sock = client(`http://127.0.0.1:${port}`, { transports: ['websocket'] });
    await new Promise<void>((ok, bad) => {
      sock.on('connect', () => ok());
      sock.on('connect_error', bad);
    });
    sock.close();
    await app.close();
  });
});
