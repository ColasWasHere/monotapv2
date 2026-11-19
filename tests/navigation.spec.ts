import { expect, test } from '@playwright/test';

const entry = '/monotapmain.html';
const session = { user: { id: 'navigation-student', name: 'Student', email: 'student@ortigas-cainta.sti.edu.ph', role: 'user', tier: 'free', isTest: false }, expiresAt: new Date(Date.now() + 86400000).toISOString() };
const state = { version: 1, contacts: [{ id: 'trusted-default', name: 'Trusted contact', number: '09670260645', relationship: 'Default contact' }], primaryId: 'trusted-default', onboarded: true };

for (const onboarded of [true, false]) {
  for (const [destination, heading] of [['contacts', 'My contacts.'], ['settings', 'A little control.']]) {
    test(`the ${destination} destination survives login${onboarded ? '' : ' and first setup'}`, async ({ page }) => {
      await page.addInitScript(saved => localStorage.setItem('monotap.v1', JSON.stringify(saved)), { ...state, onboarded });
      await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Log in.' } }));
      await page.route('**/api/auth/capabilities', route => route.fulfill({ json: { login: true, signup: true, email: false, verification: false } }));
      await page.route('**/api/auth/login', route => route.fulfill({ json: session }));
      await page.route('**/api/auth/call-access', route => route.fulfill({ json: { available: true, remaining: 2, limit: 2, tier: 'free', serverNow: Date.now(), refreshAt: null } }));
      await page.goto(`${entry}#/app/${destination}`);
      await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
      await page.getByLabel('School username').fill('student');
      await page.getByLabel('Password', { exact: true }).fill('StudentPassword123');
      await page.getByRole('button', { name: 'Log in', exact: true }).click();
      if (!onboarded) await page.getByRole('button', { name: "Looks good, let's start" }).click();
      await expect(page).toHaveURL(new RegExp(`#/app/${destination}$`));
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      if (onboarded && destination === 'contacts') {
        await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Settings', exact: true }).click();
        await page.getByRole('button', { name: 'Reset Monotap' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Reset this device' }).click();
        await page.getByRole('button', { name: "Looks good, let's start" }).click();
        await expect(page).toHaveURL(/#\/app$/);
        await expect(page.getByRole('heading', { name: "You're one tap away." })).toBeVisible();
      }
    });
  }
}
