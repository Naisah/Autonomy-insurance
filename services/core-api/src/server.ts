import { buildApp } from './app.js';
import { exitOnBadConfig, noPlaceholder, origin } from './config-check.js';

exitOnBadConfig('core-api', [
  { name: 'DATABASE_URL', why: 'the core database' },
  { name: 'AUTH_JWKS_URL', why: 'used to check sign-in tokens; the default is localhost' },
  { name: 'AUTH_BASE_URL', why: 'used for manager reassign and settings; the default is localhost' },
  { name: 'REWARDS_API_URL', why: 'Close period and reward effects; the default is localhost' },
  { name: 'CORS_ORIGIN', why: 'the web app address', check: origin },
  { name: 'SERVICE_CLIENT_SECRET', why: 'must match CORE_SERVICE_SECRET used when seeding auth', check: noPlaceholder },
  {
    name: 'STORAGE_DRIVER',
    why: 'chat files; free hosts wipe the local disk on every restart',
    check: (v) =>
      v !== 'supabase' ? 'must be supabase on a host' : !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY ? 'needs SUPABASE_URL and SUPABASE_SERVICE_KEY' : null,
  },
]);

const app = await buildApp({ logger: true });
await app.listen({ port: Number(process.env.PORT ?? 4002), host: '0.0.0.0' });
