import { buildApp } from './app.js';
import { exitOnBadConfig, origin } from './config-check.js';

exitOnBadConfig('auth', [
  { name: 'DATABASE_URL', why: 'the auth database' },
  { name: 'AUTH_JWT_PRIVATE_KEY', why: 'without it a new signing key is made on every start, and everyone is signed out' },
  { name: 'CORS_ORIGIN', why: 'the web app address', check: origin },
  { name: 'CORE_API_URL', why: 'new accounts and changes reach core-api through it' },
]);

const app = await buildApp({ logger: true });
const port = Number(process.env.PORT ?? 4001);
await app.listen({ port, host: '0.0.0.0' });
