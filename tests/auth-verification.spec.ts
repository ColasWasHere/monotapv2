import { expect, test } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const entry = '/monotapmain.html';
const session = { user: { id: 'verified-1', name: 'Sample Student', email: 'sample@ortigas-cainta.sti.edu.ph', role: 'user', tier: 'free' }, expiresAt: new Date(Date.now() + 86400000).toISOString() };
const challenge = () => ({ challengeId: 'challenge-1', email: session.user.email, kind: 'signup', expiresAt: Date.now() + 600000, resendAt: Date.now() + 60000 });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Please log in.' } }));
  await page.route('**/api/auth/capabilities', route => route.fulfill({ json: { signup: true, login: true, verification: true, email: true, sms: false } }));
});

test('student signup saves enrollment details and waits for a valid email code', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  let signupBody: unknown;
  let verifyBody: unknown;
  await page.route('**/api/auth/signup', route => { signupBody = route.request().postDataJSON(); return route.fulfill({ json: challenge() }); });
  await page.route('**/api/auth/verify', route => {
    verifyBody = route.request().postDataJSON();
    return (verifyBody as { code: string }).code === '123456' ? route.fulfill({ json: session }) : route.fulfill({ status: 400, json: { error: 'That code is incorrect. Please try again.' } });
  });
  await page.goto(entry + '#/signup');
  await page.getByLabel('Full name').fill('Sample Student');
  await page.getByLabel('Grade / year level').selectOption('Grade 12');
  await page.getByLabel('Section', { exact: true }).fill('MAWD 2-102');
  await page.getByLabel('School username').fill('sample');
  await page.getByLabel('Password', { exact: true }).fill('SamplePassword123!');
  await page.getByRole('button', { name: 'Continue to verification' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  await expect(page).toHaveURL(/#\/signup$/);
  expect(signupBody).toEqual({ name: 'Sample Student', email: session.user.email, password: 'SamplePassword123!', gradeYear: 'Grade 12', section: 'MAWD 2-102' });
  await page.getByLabel('Verification code').fill('111111');
  await page.getByRole('button', { name: 'Verify & continue' }).click();
  await expect(page.getByRole('alert')).toContainText('That code is incorrect');
  await expect(page.getByLabel('Verification code')).toHaveValue('111111');
  await page.getByLabel('Verification code').fill('123456');
  await page.getByRole('button', { name: 'Verify & continue' }).click();
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
  expect(verifyBody).toEqual({ challengeId: 'challenge-1', code: '123456' });
  expect(errors).toEqual([]);
});

test('email-code login sends a code and supports changing the email', async ({ page }) => {
  let loginBody: unknown;
  await page.route('**/api/auth/login', route => { loginBody = route.request().postDataJSON(); return route.fulfill({ json: { ...challenge(), kind: 'login' } }); });
  await page.goto(entry + '#/login');
  await expect(page.getByRole('tab', { name: 'Email a code' })).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('School username').fill('sample');
  await page.getByRole('button', { name: 'Send verification code' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  expect(loginBody).toEqual({ email: session.user.email, method: 'email' });
  await expect(page.getByRole('button', { name: /Resend in/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Change email' }).click();
  await expect(page.getByLabel('School username')).toBeVisible();
  await expect(page.getByLabel('Verification code')).toHaveCount(0);
});

test('password login requests its email second factor and demo password length remains supported', async ({ page }) => {
  let body: unknown;
  await page.route('**/api/auth/login', route => { body = route.request().postDataJSON(); return route.fulfill({ json: { ...challenge(), kind: 'login' } }); });
  await page.goto(entry + '#/login');
  await page.getByRole('tab', { name: 'Use password' }).click();
  await page.getByLabel('School username').fill('Admin1');
  await page.getByLabel('Password', { exact: true }).fill('demo123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  expect(body).toEqual({ email: 'admin1@ortigas-cainta.sti.edu.ph', password: 'demo123' });
});

test('signup and verification fit a narrow phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.route('**/fonts/*.woff2', route => route.abort());
  await page.route('**/api/auth/signup', route => route.fulfill({ json: challenge() }));
  await page.goto(entry + '#/signup');
  await page.getByLabel('Full name').fill('Sample Student');
  await page.getByLabel('Grade / year level').selectOption('Grade 12');
  await page.getByLabel('Section', { exact: true }).fill('MAWD 2-102');
  await page.getByLabel('School username').fill('sample');
  await page.getByLabel('Password', { exact: true }).fill('SamplePassword123!');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: join(tmpdir(), 'monotap-signup-phone.png'), fullPage: true });
  await page.getByRole('button', { name: 'Continue to verification' }).click();
  await expect(page.getByLabel('Verification code')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: join(tmpdir(), 'monotap-verification-phone.png'), fullPage: true });
});
