import { expect, test } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const entry = '/monotapmain.html';
const admin = { user: { id: 'admin-1', name: 'Monotap Admin', email: 'admin@ortigas-cainta.sti.edu.ph', username: 'admin', role: 'admin', isTest: false }, expiresAt: new Date(Date.now() + 86400000).toISOString() };
const student = { id: 'student-1', name: 'Sample Student', email: 'sample@ortigas-cainta.sti.edu.ph', username: 'sample', role: 'user', isTest: true, createdAt: Date.now(), bonusCalls: 0 };
const dashboard = { stats: { accounts: 2, admins: 1, testAccounts: 1, activeSessions: 2, callsToday: 0, bonusCalls: 0 }, recentActivity: [] as unknown[] };
test.beforeEach(async ({ page }) => {
  await page.route('**/api/auth/capabilities', route => route.fulfill({ json: { signup: true, login: true, verification: false, email: false, sms: false } }));
  await page.route('**/api/admin/locations', route => route.fulfill({ json: { locations: [] } }));
  await page.route('**/api/admin/database?*', route => route.fulfill({ json: { section: 'accounts', columns: ['name', 'email'], rows: [{ name: student.name, email: student.email }], total: 1, page: 1, hasMore: false } }));
});
test.beforeEach(async ({ page }) => {
  await page.route('**/api/admin/locations', route => route.fulfill({ json: { locations: [] } }));
  await page.route('**/api/admin/database?*', route => route.fulfill({ json: { section: 'accounts', columns: ['name'], rows: [], page: 1, total: 0, hasMore: false } }));
});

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
  await expect(page.getByRole('status').filter({ hasText: '5 additional call uses given' })).toBeVisible();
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

test('admins grant calls by Gmail and change subscription tiers', async ({ page }) => {
  let grantBody: unknown;
  let tierBody: unknown;
  await page.route('**/api/auth/session', route => route.fulfill({ json: admin }));
  await page.route('**/api/admin/dashboard', route => route.fulfill({ json: dashboard }));
  await page.route('**/api/admin/users?*', route => route.fulfill({ json: { users: [{ ...student, isTest: false }] } }));
  await page.route('**/api/admin/call-grants', route => { grantBody = route.request().postDataJSON(); return route.fulfill({ json: { ok: true, bonusCalls: 4 } }); });
  await page.route('**/api/admin/subscriptions', route => { tierBody = route.request().postDataJSON(); return route.fulfill({ json: { ok: true } }); });
  await page.goto(entry + '#/admin');
  await page.getByRole('button', { name: 'Give calls by email' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Account email').fill('student@gmail.com');
  await modal.getByLabel('Additional call uses').fill('4');
  await modal.getByLabel('Reason').fill('School support');
  await modal.getByRole('button', { name: 'Give call uses', exact: true }).click();
  await expect(modal).toHaveCount(0);
  expect(grantBody).toEqual({ email: 'student@gmail.com', amount: 4, reason: 'School support' });
  await page.getByRole('button', { name: 'Change tier for Sample Student' }).click();
  await modal.getByLabel('Subscription tier').selectOption('ultra');
  await modal.getByLabel('Reason').fill('School showcase');
  await modal.getByRole('button', { name: 'Apply tier' }).click();
  await expect(modal).toHaveCount(0);
  expect(tierBody).toEqual({ userId: student.id, tier: 'ultra', reason: 'School showcase' });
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

test('monitoring accounts see location and database records with read-only controls', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  let databaseSection = '';
  await page.route('**/api/auth/session', route => route.fulfill({ json: { ...admin, user: { ...admin.user, role: 'monitor' } } }));
  await page.route('**/api/admin/dashboard', route => route.fulfill({ json: dashboard }));
  await page.route('**/api/admin/users?*', route => route.fulfill({ json: { users: [student] } }));
  await page.route('**/api/admin/locations', route => route.fulfill({ json: { locations: [{ id: 'location-1', userName: student.name, username: student.username, email: student.email, createdAt: Date.now(), latitude: 14.5872, longitude: 121.1169, accuracy: 18, locationStatus: 'shared', ip: '192.0.2.1', city: 'Cainta', region: 'Rizal', country: 'PH' }] } }));
  await page.route('**/api/admin/database?*', route => {
    databaseSection = new URL(route.request().url()).searchParams.get('section')!;
    return route.fulfill({ json: { section: databaseSection, columns: ['email'], rows: [{ email: student.email }], total: 1, page: 1, hasMore: false } });
  });
  await page.goto(entry + '#/admin');
  await expect(page.getByRole('heading', { name: 'Monitoring dashboard' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Call locations' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open map' })).toHaveAttribute('href', /14\.5872,121\.1169/);
  await expect(page.getByText('Network IP: 192.0.2.1')).toBeVisible();
  await expect(page.getByRole('button', { name: /Give calls|Change tier|Sign out/ })).toHaveCount(0);
  await page.getByLabel('Record section').selectOption('sessions');
  await expect.poll(() => databaseSection).toBe('sessions');
  await expect(page.getByRole('region', { name: 'Database table' })).toContainText(student.email);
  await page.screenshot({ path: join(tmpdir(), 'monotap-monitor-dashboard.png'), fullPage: true });
  expect(errors).toEqual([]);
});
