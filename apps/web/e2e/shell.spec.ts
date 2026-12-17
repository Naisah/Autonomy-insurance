// T060 shell checks in a real browser. auth and core-api are mocked with page.route, so the
// test needs no services.
import { expect, test, type Page } from '@playwright/test';

const AUTH = 'http://localhost:4001';
const CORE = 'http://localhost:4002';

function user(role: 'Client' | 'Agent' | 'Manager' | 'Admin') {
  return { id: '00000000-0000-4000-8000-000000000001', email: 'u@example.com', fullName: `Test ${role}`, role, status: 'Active', createdAt: new Date().toISOString() };
}

async function mockAuth(page: Page, opts: { role: 'Client' | 'Agent' | 'Manager' | 'Admin'; refreshOk: number; meStatus?: number }) {
  const counts = { refresh: 0, me: 0 };
  let refreshesLeft = opts.refreshOk;
  await page.route(`${AUTH}/auth/refresh`, (route) => {
    counts.refresh += 1;
    if (refreshesLeft-- > 0) return route.fulfill({ status: 200, json: { accessToken: `token-${counts.refresh}`, expiresInSeconds: 900 } });
    return route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: 'Sign in again', requestId: 'r' } } });
  });
  await page.route(`${AUTH}/auth/me`, (route) => {
    counts.me += 1;
    if (opts.meStatus && opts.meStatus !== 200) {
      return route.fulfill({ status: opts.meStatus, json: { error: { code: 'UNAUTHORIZED', message: 'Sign in again', requestId: 'r' } } });
    }
    return route.fulfill({ status: 200, json: user(opts.role) });
  });
  await page.route(`${CORE}/**`, (route) => route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'x', requestId: 'r' } } }));
  return counts;
}

test('a 401 triggers one refresh, then the session-expired modal', async ({ page }) => {
  // The first refresh (page load) works; /auth/me answers 401; the one retry refresh fails.
  const counts = await mockAuth(page, { role: 'Client', refreshOk: 1, meStatus: 401 });
  await page.goto('/client');
  const dialog = page.getByRole('dialog', { name: 'Your session expired' });
  await expect(dialog).toBeVisible();
  expect(counts.refresh).toBe(2); // page load + exactly one refresh for the 401
  expect(counts.me).toBe(1); // no retry after the failed refresh
  await dialog.getByRole('button', { name: 'Sign in again' }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fclient$/);
});

test('a role cannot open another role’s route', async ({ page }) => {
  await mockAuth(page, { role: 'Client', refreshOk: 5 });
  await page.goto('/agent/claims');
  await expect(page.getByRole('heading', { name: "You don't have access to this page" })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Client navigation' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to my home page' }).click();
  await expect(page).toHaveURL(/\/client$/);
});

test('each role sees only its own navigation', async ({ page }) => {
  const expected = {
    Client: ['Home', 'Chat', 'Estimate', 'Claims', 'Profile'],
    Agent: ['Clients', 'Estimates', 'Chats', 'Claims'],
    Manager: ['Team', 'Escalations', 'Reports'],
    Admin: ['Accounts', 'Roles', 'Reports', 'Settings'],
  } as const;
  for (const role of Object.keys(expected) as (keyof typeof expected)[]) {
    await page.unrouteAll();
    await mockAuth(page, { role, refreshOk: 5 });
    await page.goto(`/${role.toLowerCase()}`);
    const nav = page.getByRole('navigation', { name: `${role} navigation` });
    await expect(nav.getByRole('link')).toHaveText([...expected[role]]);
  }
});

test('a signed-out visitor is sent to login', async ({ page }) => {
  await mockAuth(page, { role: 'Client', refreshOk: 0 });
  await page.goto('/manager');
  await expect(page).toHaveURL(/\/login\?next=%2Fmanager$/);
});
