// T110 smoke flows for each role against the real local stack (auth, core-api, rewards-api and
// the web dev server, seeded by scripts/demo-reset.ps1). These flows change demo data, so they
// run only with E2E_STACK=1; reset the demo afterwards. See docs/demo-script.md section 4.
//   $env:E2E_STACK=1; npx playwright test demo-stack
import { expect, test, type Browser, type Page } from '@playwright/test';

const WEB = process.env.E2E_WEB_URL ?? 'http://localhost:5173';
const PASSWORD = process.env.E2E_PASSWORD ?? 'Autonomy2026';
const enabled = process.env.E2E_STACK === '1';

const people = {
  elena: 'elena.rostova@example.com', // Client, agent Maya, has a policy
  nadia: 'nadia.chen@example.com', // Client, agent Maya
  maya: 'maya.santos@example.com', // Agent
  marco: 'marco.villanueva@example.com', // Manager
  admin: 'admin@example.com',
};

async function signIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${WEB}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15_000 });
  return page;
}

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;

test.describe('demo smoke flows on the local stack', () => {
  test.skip(!enabled, 'Set E2E_STACK=1 with the demo stack running (docs/demo-script.md).');
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(60_000);

  test('every role signs in and lands on its home', async ({ browser }) => {
    const homes: [string, RegExp, string][] = [
      [people.elena, /\/client/, 'Chat'],
      [people.maya, /\/agent/, 'Agent desk'],
      [people.marco, /\/manager/, 'Manager desk'],
      [people.admin, /\/admin/, 'Admin console'],
    ];
    for (const [email, path, text] of homes) {
      const page = await signIn(browser, email);
      await expect(page).toHaveURL(path);
      await expect(page.getByRole('main')).toContainText(text);
      await page.context().close();
    }
  });

  test('client chat reaches the agent live', async ({ browser }) => {
    const elena = await signIn(browser, people.elena);
    await elena.goto(`${WEB}/client/chat`);
    const maya = await signIn(browser, people.maya);
    await maya.goto(`${WEB}/agent/chats`);
    await maya.getByRole('button', { name: /Elena Rostova/ }).first().click();
    const text = `Smoke hello ${Date.now()}`;
    await elena.getByLabel('Message', { exact: true }).fill(text);
    await elena.getByRole('button', { name: 'Send' }).click();
    await expect(maya.getByText(text).last()).toBeVisible({ timeout: 5_000 });
  });

  test('estimate to policy: client sends, agent approves', async ({ browser }) => {
    const coverage = 1_000_000 + (Date.now() % 900) * 1000;
    const nadia = await signIn(browser, people.nadia);
    await nadia.goto(`${WEB}/client/estimate`);
    await nadia.getByLabel('Coverage amount (₱)').fill(String(coverage));
    await expect(nadia.getByTestId('premium')).toBeVisible();
    await nadia.getByRole('button', { name: 'Send to agent' }).click();
    await expect(nadia.getByText(/Sent to your agent/).first()).toBeVisible();

    const maya = await signIn(browser, people.maya);
    await maya.goto(`${WEB}/agent/estimates`);
    await maya.getByRole('button', { name: new RegExp(`Nadia Chen.*${peso(coverage).replace(/[.₱]/g, '\\$&')}`) }).click();
    await maya.getByRole('button', { name: 'Approve' }).click();
    await expect(maya.getByRole('status').filter({ hasText: /Policy .* created for Nadia Chen/ })).toBeVisible();
  });

  test('claim: client saves a draft with a document, reviews and submits; agent approves', async ({ browser }) => {
    const amount = 10_000 + (Date.now() % 9000);
    const elena = await signIn(browser, people.elena);
    await elena.goto(`${WEB}/client/claims`);
    await elena.getByLabel('Event date').fill('2026-12-01');
    await elena.getByLabel('Amount requested').fill(String(amount));
    await elena.getByLabel('Description').fill('Smoke test claim');
    await elena.getByLabel('Add documents').setInputFiles({ name: 'bill.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 smoke') });
    await elena.getByRole('button', { name: 'Save draft' }).click();
    await expect(elena.getByText(/Draft saved/)).toBeVisible();
    await elena.getByRole('button', { name: 'Review claim' }).click();
    await expect(elena.getByText('bill.pdf (1 KB)').first()).toBeVisible();
    await elena.getByRole('button', { name: 'Submit claim' }).click();
    await expect(elena.getByText(/^Claim CLM-\d+ \(Submitted\)$/)).toBeVisible();

    const maya = await signIn(browser, people.maya);
    await maya.goto(`${WEB}/agent/claims`);
    const row = maya.getByRole('listitem').filter({ hasText: `₱${amount.toLocaleString()}` });
    await row.getByRole('button', { name: 'Review' }).click();
    await maya.getByRole('button', { name: 'Approve' }).click();
    await expect(maya.getByRole('listitem').filter({ hasText: `₱${amount.toLocaleString()}` })).toContainText('Approved');
  });

  test('manager sees escalations and team reports', async ({ browser }) => {
    const marco = await signIn(browser, people.marco);
    await marco.goto(`${WEB}/manager/escalations`);
    await expect(marco.getByRole('main')).toContainText('Escalated chats');
    await marco.goto(`${WEB}/manager/reports`);
    await expect(marco.getByRole('main')).toContainText('Team reports');
  });

  // Guards the bug where the agent desk, agent chats, admin accounts, admin settings and the landing
  // page were wider than a phone: a one-column grid grew to a chat preview's full length, and an
  // sr-only table header escaped its scroll box. Nothing here changes data.
  test('every page fits a 360 px phone screen', async ({ browser }) => {
    const pages: [string | null, string[]][] = [
      [null, ['/', '/login', '/register']],
      [people.elena, ['/client', '/client/chat', '/client/assistant', '/client/estimate', '/client/policy', '/client/claims', '/client/profile']],
      [people.maya, ['/agent', '/agent/chats', '/agent/estimates', '/agent/claims']],
      [people.marco, ['/manager', '/manager/escalations', '/manager/reports']],
      [people.admin, ['/admin', '/admin/roles', '/admin/reports', '/admin/settings']],
    ];
    for (const [email, paths] of pages) {
      const page = email ? await signIn(browser, email) : await (await browser.newContext()).newPage();
      await page.setViewportSize({ width: 360, height: 740 });
      for (const path of paths) {
        await page.goto(`${WEB}${path}`);
        await page.waitForLoadState('networkidle');
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(width, `${path} is ${width}px wide`).toBeLessThanOrEqual(360);
      }
      await page.context().close();
    }
  });

  test('admin creates a staff account and sees the temporary password once', async ({ browser }) => {
    const admin = await signIn(browser, people.admin);
    await admin.goto(`${WEB}/admin`);
    await admin.getByLabel('Full name').fill('Smoke Manager');
    await admin.getByLabel('Email').fill(`smoke.manager.${Date.now()}@example.com`);
    // A Manager: a new Agent would take the waiting client (Rico Tan) and change the demo.
    await admin.getByLabel('Role').selectOption('Manager');
    await admin.getByRole('button', { name: 'Create account' }).click();
    await expect(admin.getByText(/Temporary password \(shown once\)/)).toBeVisible();
  });
});
