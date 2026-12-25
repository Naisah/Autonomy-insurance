import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Hosted, the web app and auth are on different sites, and browsers then drop auth's refresh
// cookie: every reload signed the person out. The web host forwards these paths to auth instead
// (docs/hosting-guide.md), and the app is built with VITE_AUTH_URL=/ so it calls its own
// origin. `AUTH_PROXY=https://auth.example npm run preview` does the same on a laptop, to
// rehearse a production build before hosting it.
const authPaths = ['/auth', '/users', '/me/availability', '/sso'];
const authProxy = process.env.AUTH_PROXY;

export default defineConfig({
  plugins: [react()],
  preview: authProxy
    ? { proxy: Object.fromEntries(authPaths.map((p) => [p, { target: authProxy, changeOrigin: true }])) }
    : undefined,
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    clearMocks: true,
    exclude: ['e2e/**', '**/node_modules/**'],
  },
});
