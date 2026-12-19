import { buildApp } from './app.js';

const app = await buildApp({ logger: true });
await app.listen({ port: Number(process.env.PORT ?? 4002), host: '0.0.0.0' });
