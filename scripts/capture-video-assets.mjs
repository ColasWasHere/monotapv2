import { chromium, expect } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const output = resolve('artifacts/media/captures');
const base = new URL(process.env.MONOTAP_CAPTURE_URL || 'http://127.0.0.1:5173/monotapmain.html');
base.search = '';
base.hash = '';
await mkdir(output, { recursive: true });
const original = createHash('sha256').update(await readFile(resolve('public/downloads/monotap-original-logo.png'))).digest('hex');
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: Number(process.env.MONOTAP_CAPTURE_SCALE || 3), colorScheme: 'light', reducedMotion: 'reduce' });
const page = await context.newPage();
const account = { user: { id: 'media-demo', name: 'Demo Student', email: 'demo.student@ortigas-cainta.sti.edu.ph', username: 'demo.student', role: 'user', tier: 'pro', isTest: false }, expiresAt: new Date(Date.now() + 86400000).toISOString() };
const student = { ...account.user, gradeYear: 'Grade 12', section: 'MAWD 2-102' };
const demonstrationLocation = { id: 'demo-location', userName: 'Demo Student', username: 'demo.student', email: account.user.email, createdAt: Date.now() - 120000, latitude: 14.5921, longitude: 121.1123, accuracy: 25, locationStatus: 'shared', ip: '203.0.113.42', city: 'Cainta', region: 'Rizal', country: 'PH' };
const errors = [];
const shots = [];
let signedIn = false;
page.on('pageerror', error => errors.push(error.message));
await page.route('**/api/auth/**', async route => {
  const pathname = new URL(route.request().url()).pathname;
  if (pathname.includes('call-access')) return route.fulfill({ json: { available: true, remaining: 10, limit: 10, tier: 'pro', unlimited: false, serverNow: Date.now(), refreshAt: null } });
  if (pathname.includes('capabilities')) return route.fulfill({ json: { login: true, signup: true, verification: true, email: true, sms: false } });
  if (pathname.endsWith('/signup')) return route.fulfill({ json: { challengeId: 'fictional-challenge', email: account.user.email, kind: 'signup', expiresAt: Date.now() + 600000, resendAt: Date.now() + 60000 } });
  if (pathname.endsWith('/verify')) { signedIn = true; return route.fulfill({ json: account }); }
  return route.fulfill(signedIn ? { json: account } : { status: 401, json: { error: 'Please log in to continue.' } });
});
await page.route('**/api/admin/**', async route => {
  const pathname = new URL(route.request().url()).pathname;
  if (pathname.endsWith('/locations')) return route.fulfill({ json: { locations: [demonstrationLocation] } });
  if (pathname.endsWith('/users')) return route.fulfill({ json: { users: [{ ...student, createdAt: Date.now() - 86400000, bonusCalls: 3 }] } });
  if (pathname.endsWith('/database')) return route.fulfill({ json: { section: 'accounts', columns: ['name', 'email', 'role', 'tier'], rows: [student], page: 1, total: 1, hasMore: false } });
  return route.fulfill({ json: { stats: { accounts: 24, admins: 1, monitors: 1, testAccounts: 1, activeSessions: 8, callsToday: 5, bonusCalls: 12 }, recentActivity: [] } });
});
await page.route('**/downloads.json', route => route.fulfill({ json: { android: true } }));
await page.addInitScript(() => {
  if (localStorage.getItem('monotap.theme.rules.v1') === null) localStorage.setItem('monotap.theme.rules.v1', 'light');
});

async function capture(name, selector, current = page) {
  await current.evaluate(() => document.fonts.ready);
  const target = selector ? current.locator(selector) : current;
  const box = selector ? await target.boundingBox() : current.viewportSize();
  await target.screenshot({ path: resolve(output, `${name}.png`), animations: 'disabled', omitBackground: name === 'ad-logo', style: name.startsWith('ad-contacts-') || name === 'ad-location' ? '.mobile-app-nav { visibility: hidden !important; }' : '' });
  shots.push({ name, selector: selector || 'viewport', viewport: current.viewportSize(), bounds: box, theme: await current.evaluate(() => document.documentElement.getAttribute('data-theme')), palette: await current.evaluate(() => document.documentElement.getAttribute('data-palette')), scale: Number(process.env.MONOTAP_CAPTURE_SCALE || 3) });
  console.log(`Captured ${name}`);
}

async function theme(value) {
  await page.evaluate(mode => localStorage.setItem('monotap.theme.rules.v1', mode), value);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', value);
}

await page.goto(base.href);
await expect(page.locator('.mt-circle-canvas')).toHaveCSS('display', 'grid');
await expect(page.locator('.mt-device')).toHaveCount(0);
for (const mode of ['light', 'dark']) {
  await theme(mode);
  await capture(`landing-desktop-${mode}`);
}
await theme('light');
for (const [person, filename] of [['Family', 'family'], ['Friend', 'friend'], ['Your person', 'your-person']]) {
  await page.getByRole('button', { name: `Choose ${person} in preview`, exact: true }).click();
  await capture(`ad-circle-${filename}`, '.mt-circle-scene');
}
await page.getByRole('button', { name: 'Try the call button preview', exact: true }).click();
await capture('ad-circle-connected', '.mt-circle-scene');
await capture('ad-process', '.mt-process');
await capture('ad-ledger', '.mt-ledger');
await page.setViewportSize({ width: 390, height: 844 });
for (const mode of ['light', 'dark']) {
  await theme(mode);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await capture(`landing-mobile-${mode}`);
}
await theme('light');
await capture('ad-location-map', '.mt-location-map');

const mark = await context.newPage();
await mark.setViewportSize({ width: 512, height: 512 });
await mark.goto(new URL('/icon.svg', base).href);
await capture('ad-logo', 'svg', mark);
await mark.close();

await page.setViewportSize({ width: 1000, height: 900 });
await theme('light');
await page.goto(base.href + '#/signup');
await page.locator('.auth-form button[type=submit]').waitFor();
await page.locator('input[name=name]').fill('Demo Student');
await page.getByLabel('Grade / year level').selectOption('Grade 12');
await page.locator('input[name=section]').fill('MAWD 2-102');
await page.getByLabel('School username').fill('demo.student');
await page.locator('input[name=password]').fill('demo-password-123');
await page.locator('.auth-card h2').click();
await capture('signup', '.auth-card');
await page.getByRole('button', { name: 'Continue to verification', exact: true }).click();
await page.getByLabel('Verification code').waitFor();
await capture('signup-verify', '.auth-card');
await page.evaluate(() => localStorage.setItem('monotap.v1', JSON.stringify({ version: 1, contacts: [
  { id: 'demo-mom', name: 'Mom', number: '09175550123', relationship: 'Family' },
  { id: 'demo-friend', name: 'Alex', number: '09175550124', relationship: 'Friend' },
  { id: 'demo-teacher', name: 'School counsellor', number: '09175550125', relationship: 'School' }
], primaryId: 'demo-mom', onboarded: false })));
await page.getByLabel('Verification code').fill('123456');
await page.getByRole('button', { name: 'Verify & continue', exact: true }).click();
await page.locator('.onboarding-main').waitFor();
await page.reload();
await page.locator('.onboarding-main').waitFor();
await capture('onboarding', '.onboarding-main');
await page.locator('.onboarding-contact button').click();
await page.getByRole('dialog').waitFor();
await capture('editor', '.modal');
await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
await page.locator('.onboarding-main > .button.primary').click();
await page.locator('.call-panel').waitFor();
await capture('dashboard');
await capture('call-panel', '.call-panel');
await capture('call-access', '.call-access');
await capture('call-location', '.app-main');
await page.getByRole('navigation', { name: 'App', exact: true }).locator('a[href="#/app/contacts"]').click();
await page.locator('.manage-contacts').waitFor();
await capture('contacts');
await capture('walkthrough-contacts', '.manage-contacts');
await page.getByRole('navigation', { name: 'App', exact: true }).locator('a[href="#/app/settings"]').click();
await capture('plans', '.subscription-plans');
await capture('themes', '.settings-section:has(.palette-options)');
await page.getByRole('button', { name: 'Install options', exact: true }).click();
await page.getByRole('dialog').waitFor();
await capture('install', '.modal');
await page.getByRole('button', { name: 'Close dialog', exact: true }).click();

await page.setViewportSize({ width: 390, height: 844 });
for (const mode of ['light', 'dark']) {
  await theme(mode);
  await page.goto(base.href + '#/app');
  await page.locator('.call-panel').waitFor();
  if (mode === 'light') await capture('mobile-dashboard');
  await capture(`ad-call-panel-${mode}`, '.call-panel');
  await capture(`ad-call-button-${mode}`, '.main-call');
  await page.getByRole('navigation', { name: 'Mobile app', exact: true }).locator('a[href="#/app/contacts"]').click();
  await page.locator('.manage-contacts').waitFor();
  if (mode === 'light') await capture('mobile-contacts');
  await capture(`ad-contacts-${mode}`, '.manage-contacts');
}
await theme('light');
for (const [palette, label] of [['sti', 'STI blue & yellow'], ['red', 'Red & black'], ['mono', 'Black & white']]) {
  await page.goto(base.href + '#/app/settings');
  await page.getByRole('button', { name: label, exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-palette', palette);
  await page.goto(base.href + '#/app');
  await page.locator('.call-panel').waitFor();
  await capture(`ad-theme-${palette}`, '.call-panel');
}
account.user = { ...account.user, id: 'media-monitor', name: 'Demo Monitor', username: 'demo.monitor', role: 'monitor' };
await page.reload();
await page.goto(base.href + '#/admin');
await page.getByRole('heading', { name: 'Call locations', exact: true }).waitFor();
await page.locator('.admin-location-list li').waitFor();
await capture('ad-location', '.admin-locations');
await page.setViewportSize({ width: 1200, height: 900 });
await capture('monitor-locations', '.admin-locations');
await browser.close();
if (errors.length) throw new Error(errors.join('\n'));
const preserved = createHash('sha256').update(await readFile(resolve('public/downloads/monotap-original-logo.png'))).digest('hex');
if (original !== preserved) throw new Error('The original logo changed during capture.');
await writeFile(resolve(output, 'capture-manifest.json'), JSON.stringify({ capturedAt: new Date().toISOString(), source: base.href, originalLogoSha256: original, shots }, null, 2));
console.log(`Saved ${shots.length} captures to ${output}`);
