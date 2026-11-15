import { expect, test } from '@playwright/test';

const entry = '/monotapmain.html';
const admin = { user: { id: 'admin-1', name: 'Monotap Admin', email: 'admin@ortigas-cainta.sti.edu.ph', username: 'admin', role: 'admin', isTest: false }, expiresAt: new Date(Date.now() + 86400000).toISOString() };
const student = { id: 'student-1', name: 'Sample Student', email: 'sample@ortigas-cainta.sti.edu.ph', username: 'sample', role: 'user', isTest: true, createdAt: Date.now(), bonusCalls: 0 };
const dashboard = { stats: { accounts: 2, admins: 1, testAccounts: 1, activeSessions: 2, callsToday: 0, bonusCalls: 0 }, recentActivity: [] as unknown[] };

test('normal accounts cannot open admin tools, including a direct admin hash', async ({ page }) => {
  let adminRequests = 0;
  await page.route('**/api/auth/session', route => route.fulfill({ json: { ...admin, user: { ...admin.user, role: 'user' } } }));
  await page.route('**/api/admin/**', route => { adminRequests++; return route.fulfill({ status: 403, json: { error: 'Admin access only.' } }); });
  await page.goto(entry + '#/admin');
  await expect(page.getByRole('heading', { name: 'Admin access only.' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Sample Student', exact: true })).toHaveCount(0);
  expect(adminRequests).toBe(0);
});

for (const route of [entry + '#/admin', '/admin']) test(`admin link ${route} returns to admin tools after signing in`, async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Log in to continue.' } }));
  await page.route('**/api/auth/login', route => route.fulfill({ json: admin }));
  await page.route('**/api/admin/dashboard', route => route.fulfill({ json: dashboard }));
  await page.route('**/api/admin/users?*', route => route.fulfill({ json: { users: [student] } }));
  await page.goto(route);
  await page.getByLabel('School username').fill('admin');
  await page.getByLabel('Password', { exact: true }).fill('TestPassword123!');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Admin dashboard', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#\/admin$/);
});

test('call allowance distinguishes additional uses from the two daily uses', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('monotap.v1', JSON.stringify({ version: 1, contacts: [{ id: 'trusted-default', name: 'Trusted contact', number: '09670260645', relationship: 'Default contact' }], primaryId: 'trusted-default', onboarded: true })));
  await page.route('**/api/auth/session', route => route.fulfill({ json: { ...admin, user: { ...admin.user, role: 'user' } } }));
  await page.route('**/api/auth/call-access', route => route.fulfill({ json: { available: true, remaining: 5, limit: 2, bonusCalls: 3, serverNow: Date.now(), refreshAt: null } }));
  await page.goto(entry + '#/app');
  await expect(page.getByRole('status')).toContainText('2 of 2 call uses available · 3 additional uses');
  await expect(page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Trusted contact', exact: true })).toBeEnabled();
  await expect(page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);
});

test('admins give calls, search accounts, and review the saved audit record', async ({ page }) => {
  const current = structuredClone(dashboard);
  let balance = 0;
  let grantBody: unknown;
  let search = '';
  await page.route('**/api/auth/session', route => route.fulfill({ json: admin }));
  await page.route('**/api/admin/dashboard', route => route.fulfill({ json: current }));
  await page.route('**/api/admin/users?*', route => { search = new URL(route.request().url()).searchParams.get('q')!; return route.fulfill({ json: { users: [{ ...student, bonusCalls: balance }] } }); });
  await page.route('**/api/admin/call-grants', route => {
    grantBody = route.request().postDataJSON();
    balance += (grantBody as { amount: number }).amount;
    current.stats.bonusCalls = balance;
    current.recentActivity = [{ id: 'audit-1', action: 'call_grant', targetName: student.name, actorName: admin.user.name, amount: balance, reason: 'School support', createdAt: Date.now() }];
    return route.fulfill({ json: { ok: true, bonusCalls: balance } });
  });
  await page.goto(entry + '#/admin');
  await expect(page.getByRole('heading', { name: 'Admin dashboard', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sample Student', exact: true })).toBeVisible();
  await page.getByLabel('Search accounts').fill('sample');
  await expect.poll(() => search).toBe('sample');
  await page.getByRole('button', { name: 'Give calls to Sample Student' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Additional call uses').fill('5');
  await modal.getByLabel('Reason').fill('School support');
  await modal.getByRole('button', { name: 'Give call uses', exact: true }).click();
  await expect(modal).not.toBeVisible();
  await expect(page.getByRole('status')).toContainText('5 additional call uses given');
  await expect(page.getByText('School support', { exact: true })).toBeVisible();
  expect(grantBody).toEqual({ userId: student.id, amount: 5, reason: 'School support' });
});

test('a server permission denial clears previously loaded admin data', async ({ page }) => {
  let allowed = true;
  await page.route('**/api/auth/session', route => route.fulfill({ json: admin }));
  await page.route('**/api/admin/dashboard', route => allowed ? route.fulfill({ json: dashboard }) : route.fulfill({ status: 403, json: { error: 'Admin access only.' } }));
  await page.route('**/api/admin/users?*', route => route.fulfill({ json: { users: [student] } }));
  await page.goto(entry + '#/admin');
  await expect(page.getByRole('heading', { name: 'Sample Student', exact: true })).toBeVisible();
  allowed = false;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Admin access only.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sample Student', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Accounts & call giver' })).toHaveCount(0);
});

test('admin tools fit a narrow phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.route('**/api/auth/session', route => route.fulfill({ json: admin }));
  await page.route('**/api/admin/dashboard', route => route.fulfill({ json: dashboard }));
  await page.route('**/api/admin/users?*', route => route.fulfill({ json: { users: [student] } }));
  await page.goto(entry + '#/admin');
  await expect(page.getByRole('heading', { name: 'Admin dashboard', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Give calls to Sample Student' }).click();
  const box = await page.getByRole('dialog').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
});
