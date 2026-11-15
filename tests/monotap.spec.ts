import { expect, test, type Locator, type Page } from '@playwright/test';

const key = 'monotap.v1';
const entry = '/monotapmain.html';
const defaultContact = { id: 'trusted-default', name: 'Trusted contact', number: '09670260645', relationship: 'Default contact' };
const savedState = () => ({ version: 1, contacts: [defaultContact], primaryId: defaultContact.id, onboarded: true });
const account = { user: { id: 'test-student', name: 'Test Student', email: 'test.123456@ortigas-cainta.sti.edu.ph' }, expiresAt: new Date(Date.now() + 86400000).toISOString() };

async function expectReadableControl(control: Locator) {
  const contrast = await control.evaluate(async element => {
    await Promise.all(element.getAnimations().map(animation => animation.finished.catch(() => {})));
    const luminance = (color: string) => {
      const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(value => {
        const channel = Number(value) / 255;
        return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      });
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
    };
    const style = getComputedStyle(element);
    const foreground = luminance(style.color);
    const background = luminance(style.backgroundColor);
    return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
}

test.beforeEach(async ({ page }) => {
  let remaining = 2;
  await page.route('**/api/auth/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith('/call-access/consume')) remaining = Math.max(0, remaining - 1);
    if (pathname.includes('/call-access')) return route.fulfill({ json: { available: remaining > 0, remaining, limit: 2, serverNow: Date.now(), refreshAt: remaining < 2 ? Date.now() + 86400000 : null } });
    if (pathname.endsWith('/logout')) return route.fulfill({ json: { ok: true } });
    return route.fulfill({ json: account });
  });
});

async function openDashboard(page: Page) {
  await page.addInitScript(({ storageKey, state }) => {
    if (localStorage.getItem(storageKey) === null) localStorage.setItem(storageKey, JSON.stringify(state));
  }, { storageKey: key, state: savedState() });
  await page.goto(`${entry}#/app`);
  await expect(page.getByRole('heading', { name: "You're one tap away." })).toBeVisible();
}

async function openContacts(page: Page) {
  await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'My contacts' }).click();
  await expect(page.getByRole('heading', { name: 'My contacts.' })).toBeVisible();
}

async function saveContact(page: Page, name: string, number: string, primary = false) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill(name);
  await dialog.getByLabel('Phone number', { exact: true }).fill(number);
  await dialog.getByLabel(/Relationship/).fill('Family');
  if (primary) await dialog.getByLabel('Make this my one-tap contact').check();
  await dialog.getByRole('button', { name: 'Save contact' }).click();
  await expect(dialog).not.toBeVisible();
}

test('introduction, preview, install options and first setup respond without runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(entry);
  await expect(page).toHaveTitle(/Monotap/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('A little tap.');
  await page.getByRole('button', { name: 'Try the call button preview' }).click();
  await expect(page.getByText('You’ve got this', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Get the app', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('link', { name: 'Open Monotap', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
  await page.getByRole('button', { name: "Looks good, let's start" }).click();
  await expect(page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Trusted contact' })).toBeEnabled();
  expect(errors).toEqual([]);
});

test('the 3D phone rotates with keyboard and drag controls and returns to its original view', async ({ page }) => {
  await page.goto(`${entry}?concept=signal`);
  const rotation = page.getByRole('slider', { name: 'Rotate phone' });
  await expect(rotation).toHaveValue('-24');
  await rotation.focus();
  await page.keyboard.press('End');
  await expect(rotation).toHaveValue('55');
  const turned = await page.locator('.mt-device').evaluate(element => getComputedStyle(element).transform);
  await page.getByRole('button', { name: 'Reset view', exact: true }).click();
  await expect(rotation).toHaveValue('-24');
  await expect.poll(() => page.locator('.mt-device').evaluate(element => getComputedStyle(element).transform)).not.toBe(turned);
  await page.locator('.mt-scene-stage').scrollIntoViewIfNeeded();
  const stage = await page.locator('.mt-scene-stage').boundingBox();
  expect(stage).not.toBeNull();
  await page.mouse.move(stage!.x + 30, stage!.y + 40);
  await page.mouse.down();
  await page.mouse.move(stage!.x + 150, stage!.y + 40, { steps: 8 });
  await page.mouse.up();
  await expect(rotation).not.toHaveValue('-24');
  await page.getByRole('button', { name: 'Reset view', exact: true }).click();
  await expect(rotation).toHaveValue('-24');
  await page.getByRole('button', { name: 'Try the call button preview' }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Try the call button preview' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('You’ve got this', { exact: true })).toBeVisible();
});

test('reduced motion keeps the 3D preview still while explicit controls and sections stay usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${entry}?concept=signal`);
  await page.getByRole('slider', { name: 'Rotate phone' }).scrollIntoViewIfNeeded();
  const initial = await page.locator('.mt-device').evaluate(element => getComputedStyle(element).transform);
  await page.locator('.mt-scene-stage').scrollIntoViewIfNeeded();
  const stage = await page.locator('.mt-scene-stage').boundingBox();
  await page.mouse.move(stage!.x + 40, stage!.y + 100);
  await page.mouse.down();
  await page.mouse.move(stage!.x + 120, stage!.y + 100, { steps: 8 });
  await page.mouse.up();
  expect(await page.locator('.mt-device').evaluate(element => getComputedStyle(element).transform)).toBe(initial);
  const rotation = page.getByRole('slider', { name: 'Rotate phone' });
  await rotation.focus();
  await page.keyboard.press('ArrowRight');
  await expect(rotation).toHaveValue('-23');
  await page.getByRole('heading', { name: 'Your people. Your device.' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('heading', { name: 'Your people. Your device.' })).toBeVisible();
  expect(await page.locator('.mt-local-stack').evaluate(element => getComputedStyle(element).animationName)).toBe('none');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('day and night preference follows the system until selected and persists across setup and reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto(entry);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('link', { name: 'Open Monotap', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await page.getByRole('button', { name: "Looks good, let's start" }).click();
  await expect(page.getByRole('heading', { name: "You're one tap away." })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('theme changes synchronize between open tabs', async ({ page, context }) => {
  await page.goto(entry);
  const second = await context.newPage();
  await second.route('**/api/auth/**', route => route.fulfill({ json: account }));
  await second.goto(entry);
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(second.locator('html')).toHaveAttribute('data-theme', 'dark');
  await second.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await second.close();
});

test('the day and night switch remains usable when device storage is unavailable', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new DOMException('Storage disabled', 'SecurityError'); };
    Storage.prototype.setItem = () => { throw new DOMException('Storage disabled', 'SecurityError'); };
  });
  await page.goto(entry);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('night mode keeps account, call, contact and confirmation controls readable when hovered', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  let signedOut = true;
  await page.route('**/api/auth/session', route => route.fulfill(signedOut ? { status: 401, json: { error: 'Log in to continue.' } } : { json: account }));
  await page.goto(`${entry}#/signup`);
  await expectReadableControl(page.getByRole('button', { name: 'Create account' }));
  signedOut = false;
  await page.goto('about:blank');
  await openDashboard(page);
  const call = page.locator('.contact-call').first();
  await call.hover();
  await expectReadableControl(call);
  await page.getByRole('button', { name: 'Edit contact', exact: true }).click();
  await expectReadableControl(page.getByRole('dialog'));
  await page.getByRole('dialog').getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Reset Monotap' }).click();
  const reset = page.getByRole('dialog').getByRole('button', { name: 'Reset this device' });
  await reset.hover();
  await expectReadableControl(reset);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
});

test('the separate phone-front concept leaves the official design available', async ({ page }) => {
  await page.goto(`${entry}?concept=signal`);
  await expect(page.getByText('Concept B · Phone front comparison')).toBeVisible();
  await expect(page.locator('.mt-phone-screen-concept')).toBeVisible();
  await page.getByRole('button', { name: 'Try the call button preview' }).click();
  await expect(page.getByText('You’ve got this', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back to official' }).click();
  await expect(page.locator('.mt-phone-screen-concept')).toHaveCount(0);
  await expect(page.locator('.mt-circle-scene')).toBeVisible();
  await expect(page.locator('.mt-circle-person-name')).toHaveText('Family');
});

test('phone motion responds to scrolling down and reverses when scrolling up', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`${entry}?concept=signal`);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const device = page.locator('.mt-device');
  await expect.poll(() => device.evaluate(element => getComputedStyle(element).transform)).not.toBe('none');
  const initial = await device.evaluate(element => getComputedStyle(element).transform);
  await page.evaluate(() => window.scrollTo({ top: 360, behavior: 'instant' }));
  await expect.poll(() => device.evaluate(element => getComputedStyle(element).transform)).not.toBe(initial);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => device.evaluate(element => getComputedStyle(element).transform)).toBe(initial);
});

test('the contact circle switches people and offers a safe keyboard call preview', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(entry);
  await expect(page.locator('.mt-device')).toHaveCount(0);
  await expect(page.locator('video')).toHaveCount(0);
  await page.getByRole('button', { name: 'Choose Friend in preview' }).click();
  await expect(page.locator('.mt-circle-person-name')).toHaveText('Friend');
  const call = page.getByRole('button', { name: 'Try the call button preview' });
  await call.focus();
  await page.keyboard.press('Space');
  await expect(call).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('A little reassurance.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Choose Family in preview' }).click();
  await expect(call).toHaveAttribute('aria-pressed', 'false');
  expect(await page.locator('.mt-circle-connection path').evaluate(element => getComputedStyle(element).animationName)).toBe('none');
});

test('contact previews select a person and the add action opens contact setup', async ({ page }) => {
  await page.goto(entry);
  const family = page.getByRole('button', { name: 'Preview Family contact' });
  const friend = page.getByRole('button', { name: 'Preview Friend contact' });
  await expect(family).toHaveAttribute('aria-pressed', 'true');
  await friend.click();
  await expect(friend).toHaveAttribute('aria-pressed', 'true');
  await expect(family).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('status')).toContainText('Friend');
  await page.getByRole('link', { name: 'Add your person', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
});

test('contacts can be added, edited, made primary and removed while preserving one contact', async ({ page }) => {
  await openDashboard(page);
  await openContacts(page);
  await expect(page.getByRole('button', { name: 'Remove Trusted contact', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Add contact', exact: true }).click();
  await saveContact(page, 'Mom', '+63 (917) 555-0123');
  let mom = page.locator('article').filter({ has: page.getByText('Mom', { exact: true }) });
  await expect(mom.getByRole('button', { name: 'Call Mom', exact: true })).toBeEnabled();
  await mom.getByRole('button', { name: 'Make one-tap', exact: true }).click();
  await page.reload();
  mom = page.locator('article').filter({ has: page.getByText('Mom', { exact: true }) });
  await expect(mom.getByRole('button', { name: 'One-tap contact', exact: true })).toBeDisabled();
  await mom.getByRole('button', { name: 'Edit Mom', exact: true }).click();
  await saveContact(page, 'Mum', '0918 555 0123');
  await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Mum' })).toBeEnabled();
  await openContacts(page);
  await page.getByRole('button', { name: 'Remove Mum', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Remove Mum?' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove contact', exact: true }).click();
  await expect(page.getByText('Mum', { exact: true })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Trusted contact', exact: true })).toBeDisabled();
  const state = await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!), key);
  expect(state.contacts).toEqual([defaultContact]);
  expect(state.primaryId).toBe(defaultContact.id);
});

test('reset requires confirmation and restores default setup without retaining custom contacts', async ({ page }) => {
  await openDashboard(page);
  await page.getByRole('button', { name: 'Add a trusted contact' }).click();
  await saveContact(page, 'Counsellor', '09175550124', true);
  await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Reset Monotap' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!).contacts.length, key)).toBe(2);
  await page.getByRole('button', { name: 'Reset Monotap' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset this device' }).click();
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
  expect(await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!), key)).toEqual({ ...savedState(), onboarded: false });
});

test('unsafe phone links are rejected and hostile contact names render as text', async ({ page }) => {
  await openDashboard(page);
  await page.getByRole('button', { name: 'Add a trusted contact' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Save contact' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Enter a name for your contact.');
  const hostileName = '<img src=x onerror=window.__injected=true>';
  await dialog.getByLabel('Name', { exact: true }).fill(hostileName);
  for (const number of ['javascript:alert(1)', '*123#', '123;456', '123,456', '09670260645?body=x', '1234567890123456']) {
    await dialog.getByLabel('Phone number', { exact: true }).fill(number);
    await dialog.getByRole('button', { name: 'Save contact' }).click();
    await expect(dialog.getByRole('alert')).toContainText('Enter a valid phone number');
    await expect(dialog).toBeVisible();
  }
  await dialog.getByLabel('Phone number', { exact: true }).fill('09175550125');
  await dialog.getByRole('button', { name: 'Save contact' }).click();
  await openContacts(page);
  await expect(page.getByText(hostileName, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `Call ${hostileName}`, exact: true })).toBeEnabled();
  await expect(page.locator('img[src="x"], a[href^="javascript:"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __injected?: boolean }).__injected)).toBeUndefined();
});

test('corrupt saved state recovers visibly with the trusted default', async ({ page }) => {
  await page.addInitScript(storageKey => localStorage.setItem(storageKey, '{broken-json'), key);
  await page.goto(`${entry}#/app`);
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText(/saved|storage|read/i);
  await page.getByRole('button', { name: "Looks good, let's start" }).click();
  await expect(page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Trusted contact' })).toBeEnabled();
});

test('unavailable device storage keeps setup and unsaved contact edits open', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new DOMException('Storage disabled', 'SecurityError'); };
    Storage.prototype.setItem = () => { throw new DOMException('Storage disabled', 'SecurityError'); };
  });
  await page.goto(`${entry}#/app`);
  await expect(page.getByRole('alert')).toContainText(/could not save|storage|unavailable/i);
  await page.getByRole('button', { name: "Looks good, let's start" }).click();
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
  await expect(page.getByText('Saved on this device', { exact: true })).not.toBeVisible();
  await page.getByRole('button', { name: 'Choose my own contact', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name', { exact: true }).fill('Unsaved contact');
  await dialog.getByLabel('Phone number', { exact: true }).fill('09175550126');
  await dialog.getByRole('button', { name: 'Save contact' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Unsaved contact');
  await expect(dialog.getByRole('alert')).toContainText(/could not save|storage|unavailable/i);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByText('Trusted contact', { exact: true })).toBeVisible();
  await expect(page.getByText('Unsaved contact', { exact: true })).not.toBeVisible();
});

test('failed writes preserve existing contacts, primary contact and reset confirmation', async ({ page }) => {
  await openDashboard(page);
  await page.getByRole('button', { name: 'Add a trusted contact' }).click();
  await saveContact(page, 'Mom', '09175550123');
  const beforeFailure = await page.evaluate(storageKey => localStorage.getItem(storageKey), key);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage is full', 'QuotaExceededError'); };
  });

  await page.getByRole('button', { name: 'Add a trusted contact' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Name', { exact: true }).fill('Unsaved friend');
  await editor.getByLabel('Phone number', { exact: true }).fill('09175550127');
  await editor.getByRole('button', { name: 'Save contact' }).click();
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel('Name', { exact: true })).toHaveValue('Unsaved friend');
  await expect(editor.getByRole('alert')).toContainText(/could not save|storage|unavailable/i);
  await editor.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByText('Unsaved friend', { exact: true })).not.toBeVisible();
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe(beforeFailure);

  await openContacts(page);
  const mom = page.locator('article').filter({ has: page.getByText('Mom', { exact: true }) });
  const trusted = page.locator('article').filter({ has: page.getByText('Trusted contact', { exact: true }) });
  await mom.getByRole('button', { name: 'Make one-tap', exact: true }).click();
  await expect(trusted.getByRole('button', { name: 'One-tap contact', exact: true })).toBeDisabled();
  await expect(mom.getByRole('button', { name: 'Make one-tap', exact: true })).toBeEnabled();
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe(beforeFailure);

  await mom.getByRole('button', { name: 'Remove Mom', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove contact', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Remove Mom?' })).toBeVisible();
  await expect(mom).toBeVisible();
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe(beforeFailure);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();

  await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Reset Monotap' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset this device' }).click();
  await expect(page.getByRole('dialog', { name: 'Start fresh on this device?' })).toBeVisible();
  expect(await page.evaluate(storageKey => localStorage.getItem(storageKey), key)).toBe(beforeFailure);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Trusted contact' })).toBeEnabled();
  await expect(page.getByText('Mom', { exact: true })).toBeVisible();
});

test('editor focuses the name field, traps keyboard focus and restores focus on Escape', async ({ page }) => {
  await openDashboard(page);
  const trigger = page.getByRole('button', { name: 'Edit contact', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Name', { exact: true })).toBeFocused();
  for (let index = 0; index < 10; index++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('session connection errors block access until reconnecting', async ({ page }) => {
  let offline = true;
  await page.route('**/api/auth/session', route => offline ? route.abort('internetdisconnected') : route.fulfill({ json: account }));
  await page.goto(entry + '#/app');
  await expect(page.getByRole('heading', { name: 'Let’s reconnect.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Call Trusted contact' })).toHaveCount(0);
  offline = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
});

for (const width of [320, 390]) {
  test(`introduction, dashboard and contact dialog fit a ${width}px phone screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(entry);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('link', { name: 'Open Monotap', exact: true }).click();
    await page.getByRole('button', { name: "Looks good, let's start" }).click();
    await expect(page.getByRole('region', { name: 'One-tap contact' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Edit contact', exact: true }).click();
    const box = await page.getByRole('dialog').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Save contact' })).toBeVisible();
  });
}

test('signed-out students sign up with a short school username without verification codes', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Log in to continue.' } }));
  let signupBody: unknown;
  await page.route('**/api/auth/signup', async route => { signupBody = route.request().postDataJSON(); await route.fulfill({ json: account }); });
  await page.goto(`${entry}#/app`);
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
  await expect(page.getByText('Verification code', { exact: true })).toHaveCount(0);
  await expect(page.getByText('SMS', { exact: true })).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name: 'Sign up', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('Test Student');
  await page.getByLabel('School username').fill('student@gmail.com');
  await page.getByLabel('Password', { exact: true }).fill('StudentTest123!');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toContainText('school username');
  expect(signupBody).toBeUndefined();
  await page.getByLabel('School username').fill('test.123456');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Your person, one tap away.' })).toBeVisible();
  expect(signupBody).toEqual({ name: 'Test Student', email: account.user.email, password: 'StudentTest123!' });
});

test('short-username login opens the dashboard and logout retains local contacts', async ({ page }) => {
  await page.addInitScript(({ storageKey, state }) => localStorage.setItem(storageKey, JSON.stringify(state)), { storageKey: key, state: savedState() });
  await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Log in to continue.' } }));
  let loginBody: unknown;
  await page.route('**/api/auth/login', async route => { loginBody = route.request().postDataJSON(); await route.fulfill({ json: account }); });
  await page.goto(`${entry}#/login`);
  await page.getByLabel('School username').fill('TEST.123456');
  await page.getByLabel('Password', { exact: true }).fill('StudentTest123!');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: "You're one tap away." })).toBeVisible();
  expect(loginBody).toEqual({ email: account.user.email, password: 'StudentTest123!' });
  await page.getByRole('navigation', { name: 'App', exact: true }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
  expect(await page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!), key)).toEqual(savedState());
});

test('two authenticated dialer openings consume shared call access and block the third', async ({ page }) => {
  await page.addInitScript(() => {
    const target = window as unknown as { androidBridge: object; Capacitor: object; __dialerNumbers: string[] };
    target.androidBridge = {};
    target.__dialerNumbers = [];
    target.Capacitor = {
      PluginHeaders: [{ name: 'MonotapNative', methods: ['getSession', 'setSession', 'clearSession', 'openDialer'].map(name => ({ name, rtype: 'promise' })) }],
      nativePromise: async (_plugin: string, method: string, options: { number?: string }) => {
        if (method === 'getSession') return { token: 'native-test-session' };
        if (method === 'openDialer') target.__dialerNumbers.push(options.number!);
      }
    };
  });
  let consumes = 0;
  await page.route('**/api/auth/call-access/consume', async route => {
    consumes++;
    await new Promise(resolve => setTimeout(resolve, 120));
    await route.fulfill({ json: { available: consumes < 2, remaining: 2 - consumes, limit: 2, serverNow: Date.now(), refreshAt: Date.now() + 86400000 } });
  });
  await openDashboard(page);
  const primaryCall = page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Trusted contact' });
  await expect(page.getByText('2 of 2 call uses available')).toBeVisible();
  await primaryCall.click();
  await expect(primaryCall).toBeDisabled();
  await expect(page.getByText('1 of 2 call uses available')).toBeVisible();
  await expect(primaryCall).toBeEnabled();
  await primaryCall.click();
  await expect(page.getByText('0 of 2 call uses available')).toBeVisible();
  await expect(primaryCall).toBeDisabled();
  await openContacts(page);
  await expect(page.getByRole('button', { name: 'Call Trusted contact' })).toBeDisabled();
  expect(consumes).toBe(2);
  expect(await page.evaluate(() => (window as unknown as { __dialerNumbers: string[] }).__dialerNumbers)).toEqual(['09670260645', '09670260645']);
});

test('server quota denial reconciles the displayed allowance without opening a dialer', async ({ page }) => {
  await page.route('**/api/auth/call-access/consume', route => route.fulfill({ status: 429, json: { error: 'Your call access refreshes in 24 hours.', available: false, remaining: 0, limit: 2, serverNow: Date.now(), refreshAt: Date.now() + 86400000 } }));
  await openDashboard(page);
  const primaryCall = page.getByRole('region', { name: 'One-tap contact' }).getByRole('button', { name: 'Call Trusted contact' });
  await primaryCall.click();
  await expect(page.getByText('0 of 2 call uses available')).toBeVisible();
  await expect(primaryCall).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('refreshes');
});

for (const width of [320, 390]) {
  test(`signup fits a ${width}px phone screen with the fixed school domain`, async ({ page }) => {
    await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Log in to continue.' } }));
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${entry}#/signup`);
    await expect(page.getByRole('heading', { name: 'A little peace of mind.' })).toBeVisible();
    await expect(page.getByText('@ortigas-cainta.sti.edu.ph', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Create account' }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible();
  });
}
