import { expect, test } from '@playwright/test';

const entry = '/monotapmain.html';
const email = 'student@ortigas-cainta.sti.edu.ph';
const session = { user: { id: 'student', name: 'Student', username: 'student', email, role: 'user', tier: 'pro', isTest: false }, expiresAt: new Date(Date.now() + 86400000).toISOString() };
const challenge = () => ({ challengeId: 'challenge-1', email, kind: 'login', expiresAt: Date.now() + 600000, resendAt: Date.now() - 1 });
const saved = { version: 1, contacts: [{ id: 'trusted-default', name: 'Trusted contact', number: '09670260645', relationship: 'Default contact' }], primaryId: 'trusted-default', onboarded: true };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(state => {
    localStorage.setItem('monotap.v1', JSON.stringify(state));
    localStorage.setItem('monotap.theme.rules.v1', 'light');
  }, saved);
  await page.route('**/api/auth/capabilities', route => route.fulfill({ json: { signup: true, login: true, verification: true, email: true, sms: false } }));
  await page.route('**/api/auth/session', route => route.fulfill({ json: session }));
  await page.route('**/api/auth/call-access', route => route.fulfill({ json: { available: true, remaining: 10, limit: 10, tier: 'pro', serverNow: Date.now(), refreshAt: null } }));
});

test('password login waits for email verification and uses the replacement challenge after resend', async ({ page }) => {
  let verifyBody: unknown;
  let loggedIn = false;
  await page.route('**/api/auth/session', route => loggedIn ? route.fulfill({ json: session }) : route.fulfill({ status: 401, json: { error: 'Sign in.' } }));
  await page.route('**/api/auth/login', route => route.fulfill({ json: challenge() }));
  await page.route('**/api/auth/resend', route => route.fulfill({ json: { ...challenge(), challengeId: 'challenge-2' } }));
  await page.route('**/api/auth/verify', route => {
    verifyBody = route.request().postDataJSON();
    loggedIn = true;
    return route.fulfill({ json: session });
  });
  await page.goto(entry + '#/login');
  await page.getByRole('tab', { name: 'Use password' }).click();
  await page.getByLabel('School username').fill('student');
  await page.getByLabel('Password', { exact: true }).fill('StudentPassword123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: "You're one tap away." })).toHaveCount(0);
  await page.getByRole('button', { name: 'Resend code' }).click();
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button', { name: 'Verify & continue' }).click();
  await expect(page.getByRole('heading', { name: "You're one tap away." })).toBeVisible();
  expect(verifyBody).toEqual({ challengeId: 'challenge-2', code: '123456' });
});

test('student signup captures details and verifies email before opening the app', async ({ page }) => {
  let signupBody: unknown;
  await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Sign in.' } }));
  await page.route('**/api/auth/signup', route => { signupBody = route.request().postDataJSON(); return route.fulfill({ json: { ...challenge(), kind: 'signup' } }); });
  await page.route('**/api/auth/verify', route => route.fulfill({ json: session }));
  await page.goto(entry + '#/signup');
  await page.getByLabel('Full name').fill('Student');
  await page.getByLabel('Grade / year level').selectOption('Grade 12');
  await page.getByLabel('Section', { exact: true }).fill('MAWD 2-102');
  await page.getByLabel('School username').fill('student');
  await page.getByLabel('Password', { exact: true }).fill('StudentPassword123');
  await page.getByRole('button', { name: 'Continue to verification' }).click();
  await expect(page.getByRole('list', { name: 'Signup progress' }).locator('[aria-current="step"]')).toContainText('Verify email');
  expect(signupBody).toEqual({ name: 'Student', email, password: 'StudentPassword123', gradeYear: 'Grade 12', section: 'MAWD 2-102' });
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button', { name: 'Verify & continue' }).click();
  await expect(page.getByRole('heading', { name: "You're one tap away." })).toBeVisible();
});

test('monitoring accounts read locations and records without account mutation controls', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { ...session, user: { ...session.user, role: 'monitor' } } }));
  await page.route('**/api/admin/dashboard', route => route.fulfill({ json: { stats: { accounts: 1, admins: 1, testAccounts: 0, activeSessions: 1, callsToday: 1, bonusCalls: 0 }, recentActivity: [] } }));
  await page.route('**/api/admin/users?*', route => route.fulfill({ json: { users: [{ ...session.user, createdAt: Date.now(), bonusCalls: 0 }] } }));
  await page.route('**/api/admin/locations', route => route.fulfill({ json: { locations: [{ id: 'location-1', userName: 'Student', username: 'student', email, createdAt: Date.now(), latitude: 14.58, longitude: 121.1, accuracy: 20, locationStatus: 'shared', ip: '203.0.113.1', city: 'Cainta', region: 'Rizal', country: 'PH' }] } }));
  await page.route('**/api/admin/database?*', route => route.fulfill({ json: { section: 'accounts', columns: ['name'], rows: [{ name: 'Student' }], total: 1, page: 1, hasMore: false } }));
  await page.goto(entry + '#/admin');
  await expect(page.getByRole('heading', { name: 'Monitoring dashboard' })).toBeVisible();
  await expect(page.getByText('14.58000, 121.10000', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open map' })).toHaveAttribute('href', /query=14.58,121.1/);
  await expect(page.getByRole('button', { name: /Give calls|Change tier|Sign out sessions/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Database table' })).toContainText('Student');
});

test('Pro themes update the whole app and persist when returning to the website', async ({ page }) => {
  await page.goto(entry + '#/app/settings');
  await page.getByRole('button', { name: 'STI blue & yellow' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'sti');
  await page.goto(entry);
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'sti');
  await expect(page.locator('.mt-green').first()).toHaveCSS('color', 'rgb(19, 91, 182)');
});

test('Free theme choices show the tier restriction and showcase access is unlimited', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { ...session, user: { ...session.user, tier: 'free' } } }));
  await page.route('**/api/auth/call-access', route => route.fulfill({ json: { available: true, remaining: 2, limit: 2, tier: 'free', serverNow: Date.now(), refreshAt: null } }));
  await page.goto(entry + '#/app/settings');
  await expect(page.getByRole('button', { name: 'STI blue & yellow' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Black & white' })).toBeDisabled();
  await page.route('**/api/auth/session', route => route.fulfill({ json: { ...session, user: { ...session.user, tier: 'ultra', isTest: true } } }));
  await page.route('**/api/auth/call-access', route => route.fulfill({ json: { available: true, remaining: 30, limit: 30, unlimited: true, tier: 'ultra', serverNow: Date.now(), refreshAt: null } }));
  await page.goto(entry + '#/app');
  await page.reload();
  await expect(page.getByText('Unlimited call uses · Ultra showcase')).toBeVisible();
});

for (const status of ['shared', 'denied', 'unavailable'] as const) test(`dialer opening reports ${status} location without placing a call`, async ({ page }) => {
  let consumeBody: { location: Record<string, unknown>; attemptId: string } | undefined;
  await page.addInitScript(locationStatus => {
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: (success: (value: unknown) => void, failure: (value: unknown) => void) => { if (locationStatus === 'unavailable') throw new Error('Location provider unavailable'); return locationStatus === 'shared' ? success({ coords: { latitude: 14.58, longitude: 121.1, accuracy: 15 } }) : failure({ code: 1 }); } } });
    const target = window as unknown as { androidBridge: object; Capacitor: object };
    target.androidBridge = {};
    target.Capacitor = { PluginHeaders: [{ name: 'MonotapNative', methods: ['getSession', 'openDialer'].map(name => ({ name, rtype: 'promise' })) }], nativePromise: async (_plugin: string, method: string) => method === 'getSession' ? { token: 'demo-session' } : undefined };
  }, status);
  await page.route('**/api/auth/call-access/consume', route => {
    consumeBody = route.request().postDataJSON();
    return route.fulfill({ json: { available: true, remaining: 9, limit: 10, serverNow: Date.now(), refreshAt: Date.now() + 86400000 } });
  });
  await page.goto(entry + '#/app');
  await page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Trusted contact' }).click();
  await expect(page.getByText('9 of 10 call uses available')).toBeVisible();
  expect(consumeBody?.location).toEqual(status === 'shared' ? { status, latitude: 14.58, longitude: 121.1, accuracy: 15 } : { status });
  expect(consumeBody?.attemptId).toMatch(/^[\da-f-]{36}$/);
});

test('leaving the call screen during location lookup does not consume another session', async ({ page }) => {
  let consumes = 0;
  await page.addInitScript(() => {
    const target = window as unknown as { finishLocation: () => void };
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: (success: (value: unknown) => void) => { target.finishLocation = () => success({ coords: { latitude: 14.58, longitude: 121.1, accuracy: 15 } }); } } });
  });
  await page.route('**/api/auth/call-access/consume', route => { consumes++; return route.fulfill({ json: { available: true, remaining: 9, limit: 10, serverNow: Date.now(), refreshAt: null } }); });
  await page.goto(entry + '#/app');
  await page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Trusted contact' }).click();
  await page.getByRole('link', { name: 'About Monotap' }).click();
  await expect(page.locator('.mt-landing')).toBeVisible();
  await page.evaluate(() => (window as unknown as { finishLocation(): void }).finishLocation());
  await expect(page.locator('.toast[role="status"]')).toContainText('Your session changed.');
  expect(consumes).toBe(0);
});

test('a delayed email capability check preserves a password already being entered', async ({ page }) => {
  let releaseCapabilities!: () => void;
  const capabilitiesReady = new Promise<void>(resolve => { releaseCapabilities = resolve; });
  await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Sign in.' } }));
  await page.route('**/api/auth/capabilities', async route => {
    await capabilitiesReady;
    await route.fulfill({ json: { signup: true, login: true, verification: true, email: true, sms: false } });
  });
  let loginBody: unknown;
  await page.route('**/api/auth/login', route => { loginBody = route.request().postDataJSON(); return route.fulfill({ json: challenge() }); });
  await page.goto(entry + '#/login');
  await page.getByLabel('School username').fill('student');
  await page.getByLabel('Password', { exact: true }).fill('StudentPassword123');
  const response = page.waitForResponse('**/api/auth/capabilities');
  releaseCapabilities();
  await response;
  await expect(page.getByRole('tab', { name: 'Use password' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('StudentPassword123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  expect(loginBody).toEqual({ email, password: 'StudentPassword123' });
});

for (const failure of ['lost response', 'server error']) test(`retrying a call after a ${failure} reuses the saved attempt instead of spending twice`, async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', { value: undefined });
    const target = window as unknown as { androidBridge: object; Capacitor: object };
    target.androidBridge = {};
    target.Capacitor = { PluginHeaders: [{ name: 'MonotapNative', methods: ['getSession', 'openDialer'].map(name => ({ name, rtype: 'promise' })) }], nativePromise: async (_plugin: string, method: string) => method === 'getSession' ? { token: 'demo-session' } : undefined };
  });
  const attempts: string[] = [];
  const savedAttempts = new Set<string>();
  await page.route('**/api/auth/call-access', route => route.fulfill({ json: { available: savedAttempts.size === 0, remaining: Math.max(0, 1 - savedAttempts.size), limit: 2, serverNow: Date.now(), refreshAt: Date.now() + 86400000 } }));
  await page.route('**/api/auth/call-access/consume', route => {
    attempts.push(route.request().postDataJSON().attemptId);
    savedAttempts.add(attempts.at(-1)!);
    if (attempts.length === 1) return failure === 'lost response' ? route.abort('failed') : route.fulfill({ status: 500, json: { error: 'The call service did not confirm the request. Please try again.' } });
    return route.fulfill({ json: { available: false, remaining: Math.max(0, 1 - savedAttempts.size), limit: 2, serverNow: Date.now(), refreshAt: Date.now() + 86400000 } });
  });
  await page.goto(entry + '#/app');
  await page.getByRole('button', { name: 'Add a trusted contact' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Name', { exact: true }).fill('Second contact');
  await editor.getByLabel('Phone number', { exact: true }).fill('09171234567');
  await editor.getByRole('button', { name: 'Save contact' }).click();
  await expect(editor).not.toBeVisible();
  const call = page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Trusted contact' });
  await call.click();
  await expect(page.locator('.toast[role="status"]')).toContainText(/could not connect|did not confirm/);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByText('0 of 2 call uses available')).toBeVisible();
  await expect(call).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Call Second contact' })).toBeDisabled();
  await call.click();
  await expect(page.locator('.toast[role="status"]')).toContainText('Dialer opened');
  await expect(page.getByText('0 of 2 call uses available')).toBeVisible();
  await expect(call).toBeDisabled();
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toBe(attempts[0]);
});

test('a Free account resets a paid palette saved by a previous account', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { ...session, user: { ...session.user, tier: 'free' } } }));
  await page.route('**/api/auth/call-access', route => route.fulfill({ json: { available: true, remaining: 2, limit: 2, tier: 'free', serverNow: Date.now(), refreshAt: null } }));
  await page.goto(entry);
  await page.evaluate(() => localStorage.setItem('monotap.palette.v1', 'sti'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'sti');
  await page.goto(entry + '#/app');
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'red');
  expect(await page.evaluate(() => localStorage.getItem('monotap.palette.v1'))).toBe('red');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'STI blue & yellow' })).toBeDisabled();
});

test('a live tier downgrade updates the theme controls and returns the app to red', async ({ page }) => {
  let tier = 'pro';
  await page.route('**/api/auth/call-access', route => route.fulfill({ json: { available: true, remaining: tier === 'pro' ? 10 : 2, limit: tier === 'pro' ? 10 : 2, tier, serverNow: Date.now(), refreshAt: null } }));
  await page.goto(entry + '#/app/settings');
  await page.getByRole('button', { name: 'STI blue & yellow' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'sti');
  tier = 'free';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'red');
  await expect(page.getByRole('heading', { name: 'Your access · Free' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'STI blue & yellow' })).toBeDisabled();
});
