import { expect, test } from '@playwright/test';

test('landing page loads and links to sign-in', async ({ page }) => {
  await page.route('http://localhost:4001/**', (route) => route.fulfill({ status: 401, json: { error: { code: 'UNAUTHORIZED', message: 'x', requestId: 'r' } } }));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /real person/ })).toBeVisible();
  await page.getByRole('link', { name: 'Login' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to Autonomy Insurance' })).toBeVisible();
});
