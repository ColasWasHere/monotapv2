import { chromium } from '@playwright/test';
import { mkdir, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// Local media production uses fictional contacts and intercepted API responses.
// No account is created and no telephone handler is opened.
const output = resolve('artifacts/media/captures');
await mkdir(output, { recursive: true });
await mkdir(resolve('public/downloads'), { recursive: true });
await copyFile(resolve('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'), resolve('public/downloads/monotap-original-logo.png'));
const base = process.env.MONOTAP_CAPTURE_URL || 'http://localhost:4175/monotapmain.html';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: Number(process.env.MONOTAP_CAPTURE_SCALE || 1.5), colorScheme: 'light', reducedMotion: 'reduce' });
const page = await context.newPage();
const account = { user: { id: 'media-demo', name: 'Demo Student', email: 'demo.student@ortigas-cainta.sti.edu.ph', username: 'demo.student', role: 'user', isTest: true }, expiresAt: new Date(Date.now() + 86400000).toISOString() };
let signedIn = false;
await page.route('**/api/auth/**', async route => {
  const pathname = new URL(route.request().url()).pathname;
  if (pathname.includes('call-access')) return route.fulfill({ json: { available: true, remaining: 2, limit: 2, serverNow: Date.now(), refreshAt: null } });
  if (pathname.includes('capabilities')) return route.fulfill({ json: { login: true, signup: true } });
  return route.fulfill(signedIn ? { json: account } : { status: 401, json: { error: 'Please log in to continue.' } });
});
await page.addInitScript(() => localStorage.setItem('monotap.theme.v1', 'light'));
async function capture(name, selector) {
  await page.evaluate(() => document.fonts.ready);
  const target = selector ? page.locator(selector) : page;
  await target.screenshot({ path: resolve(output, `${name}.png`) });
  console.log(`Captured ${name}`);
}
await page.goto(base + '#/signup');
await page.getByRole('button', { name: 'Create account' }).waitFor();
await page.locator('input[name=name]').fill('Demo Student');
await page.getByLabel('School username').fill('demo.student');
await capture('signup', '.auth-card');
signedIn = true;
await page.evaluate(() => localStorage.setItem('monotap.v1', JSON.stringify({ version: 1, contacts: [
  { id: 'demo-mom', name: 'Mom', number: '09175550123', relationship: 'Family' },
  { id: 'demo-friend', name: 'Alex', number: '09175550124', relationship: 'Friend' },
  { id: 'demo-teacher', name: 'School counsellor', number: '09175550125', relationship: 'School' }
], primaryId: 'demo-mom', onboarded: false })));
await page.reload();
await page.getByRole('heading', { name: 'Your person, one tap away.' }).waitFor();
await capture('onboarding', '.onboarding-main');
await page.getByRole('button', { name: 'Choose my own contact', exact: true }).click();
await page.getByRole('dialog').waitFor();
await capture('editor', '.modal');
await page.getByRole('button', { name: 'Close dialog' }).click();
await page.getByRole('button', { name: "Looks good, let's start" }).click();
await page.getByRole('heading', { name: "You're one tap away." }).waitFor();
await capture('dashboard');
await capture('call-panel', '.call-panel');
await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'My contacts' }).click();
await page.getByRole('heading', { name: 'My contacts.' }).waitFor();
await capture('contacts');
await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Settings' }).click();
await page.getByRole('button', { name: 'Install options' }).click();
await page.getByRole('dialog').waitFor();
await capture('install', '.modal');
await page.getByRole('button', { name: 'Close dialog' }).click();
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(base + '#/app');
await page.getByRole('heading', { name: "You're one tap away." }).waitFor();
await capture('mobile-dashboard');
await page.getByRole('navigation', { name: 'Mobile app', exact: true }).getByRole('link', { name: 'My contacts' }).click();
await page.getByRole('heading', { name: 'My contacts.' }).waitFor();
await capture('mobile-contacts');
await browser.close();
console.log(`Saved media assets to ${output}`);
