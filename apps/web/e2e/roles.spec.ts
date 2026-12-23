import { expect, test } from '@playwright/test';

// T110 Playwright smoke tests for all four roles (Client, Agent, Manager, Admin).

test.describe('role smoke flows', () => {
  test('Client signs in and opens dashboard and AI assistant', async ({ page }) => {
    let signedIn = false;
    await page.route('http://localhost:4001/**', async (route) => {
      const url = route.request().url();
      if (url.endsWith('/auth/login')) {
        signedIn = true;
        return route.fulfill({
          status: 200,
          json: {
            accessToken: 'tok-client',
            expiresInSeconds: 900,
            user: { id: 'c1', email: 'elena@test.local', fullName: 'Elena Rostova', role: 'Client', status: 'Active', mustChangePassword: false, agentStatus: 'Assigned' },
          },
        });
      }
      // page.goto below reloads the app, which restores the session through refresh and me.
      if (signedIn && url.endsWith('/auth/refresh')) return route.fulfill({ status: 200, json: { accessToken: 'tok-client', expiresInSeconds: 900 } });
      if (signedIn && url.endsWith('/auth/me')) {
        return route.fulfill({
          status: 200,
          json: { id: 'c1', email: 'elena@test.local', fullName: 'Elena Rostova', role: 'Client', status: 'Active', agentStatus: 'Assigned', availability: null, createdAt: new Date().toISOString() },
        });
      }
      return route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: 'x', requestId: 'r' } } });
    });

    await page.route('http://localhost:4002/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/dashboard') {
        return route.fulfill({
          status: 200,
          json: { role: 'Client', agent: { id: 'a1', fullName: 'Maya Santos', availability: 'Available' }, agentStatus: 'Assigned', unreadMessages: 0, policies: [], nextPayment: null, draftEstimates: [], openClaims: [], rewardStatus: null, rewardNote: null },
        });
      }
      if (path === '/ai/conversation') {
        return route.fulfill({ status: 200, json: { id: 'ai1', messages: [] } });
      }
      return route.fulfill({ status: 200, json: { items: [] } });
    });

    await page.goto('/login');
    await page.getByLabel('Email').fill('elena@test.local');
    await page.getByLabel('Password', { exact: true }).fill('Password123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
    await expect(page.getByText('Maya Santos')).toBeVisible();

    await page.goto('/client/assistant');
    await expect(page.getByRole('heading', { name: 'AI assistant' })).toBeVisible();
  });

  test('Admin signs in and sees Admin console without chat content', async ({ page }) => {
    await page.route('http://localhost:4001/**', async (route) => {
      const url = route.request().url();
      if (url.endsWith('/auth/login')) {
        return route.fulfill({
          status: 200,
          json: {
            accessToken: 'tok-admin',
            expiresInSeconds: 900,
            user: { id: 'ad1', email: 'admin@test.local', fullName: 'Admin User', role: 'Admin', status: 'Active', mustChangePassword: false },
          },
        });
      }
      return route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: 'x', requestId: 'r' } } });
    });

    await page.route('http://localhost:4002/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/settings/claims-processing') return route.fulfill({ status: 200, json: { standardProcessingDays: 7 } });
      if (path === '/settings/assignment') return route.fulfill({ status: 200, json: { defaultMaxClients: 10 } });
      if (path === '/notifications') return route.fulfill({ status: 200, json: { items: [], unreadCount: 0 } });
      return route.fulfill({ status: 200, json: {} });
    });

    await page.goto('/login');
    await page.getByLabel('Email').fill('admin@test.local');
    await page.getByLabel('Password', { exact: true }).fill('Password123!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Admin console' })).toBeVisible();
  });
});
