import { expect, test } from '@playwright/test';

for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 1440]) {
    test(`privacy ledger and minimal contact tabs render correctly in ${theme} mode at ${width}px`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      await page.addInitScript(mode => localStorage.setItem('monotap.theme.rules.v1', mode), theme);
      await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Please log in.' } }));
      await page.goto('/monotapmain.html');

      const ledger = page.locator('.mt-ledger');
      await ledger.scrollIntoViewIfNeeded();
      await expect(ledger.locator('.mt-ledger-header')).toHaveCSS('display', 'flex');
      await expect(ledger.locator('.mt-ledger-title')).toHaveCSS('display', 'flex');
      await expect(ledger.locator('.mt-ledger-footer')).toHaveCSS('display', 'flex');
      const rows = ledger.locator('.mt-ledger-row');
      await expect(rows).toHaveCount(2);
      for (const row of await rows.all()) {
        await expect(row).toHaveCSS('display', 'flex');
        await expect(row.locator('div')).toHaveCSS('flex-direction', 'column');
        const box = await row.boundingBox();
        const name = await row.locator('strong').boundingBox();
        const caption = await row.locator('small').boundingBox();
        expect(box!.height).toBeGreaterThan(75);
        expect(caption!.y).toBeGreaterThanOrEqual(name!.y + name!.height);
      }
      const titleContrast = await ledger.locator('.mt-ledger-title').evaluate(element => {
        const luminance = (color: string) => {
          const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(value => {
            const channel = Number(value) / 255;
            return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
          });
          return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
        };
        const text = luminance(getComputedStyle(element).color);
        const background = luminance(getComputedStyle(element.closest('.mt-privacy')!).backgroundColor);
        return (Math.max(text, background) + .05) / (Math.min(text, background) + .05);
      });
      expect(titleContrast).toBeGreaterThanOrEqual(4.5);

      const action = page.locator('.mt-step-link');
      const contrast = () => action.evaluate(element => {
        const luminance = (color: string) => {
          const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(value => {
            const channel = Number(value) / 255;
            return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
          });
          return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
        };
        const text = luminance(getComputedStyle(element).color);
        const background = luminance(getComputedStyle(element.closest('.mt-landing')!).backgroundColor);
        return (Math.max(text, background) + .05) / (Math.min(text, background) + .05);
      });
      expect(await contrast()).toBeGreaterThanOrEqual(4.5);
      await action.hover();
      expect(await contrast()).toBeGreaterThanOrEqual(4.5);

      await expect(page.locator('.mt-circle-canvas')).toHaveCSS('display', 'grid');
      for (const person of ['Family', 'Friend', 'Your person']) {
        await page.getByRole('button', { name: `Choose ${person} in preview`, exact: true }).click();
        await expect(page.locator('.mt-circle-person-name')).toHaveText(person);
        await expect(page.getByRole('button', { name: `Choose ${person} in preview`, exact: true })).toHaveAttribute('aria-pressed', 'true');
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });
  }
}

for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 390, 768]) {
    test(`circle center labels stay clear of controls in ${theme} mode at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
      await page.addInitScript(mode => localStorage.setItem('monotap.theme.rules.v1', mode), theme);
      await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Please log in.' } }));
      await page.goto('/monotapmain.html');
      await page.evaluate(() => document.fonts.ready);

      const name = page.locator('.mt-circle-person-name');
      const caption = page.locator('.mt-circle-caption');
      const controls = page.locator('.mt-circle-person, .mt-circle-add');
      await expect(controls).toHaveCount(4);
      for (const person of ['Family', 'Friend', 'Your person']) {
        await page.getByRole('button', { name: `Choose ${person} in preview`, exact: true }).click();
        await expect(name).toHaveText(person);
        for (const label of [name, caption]) {
          const labelBox = await label.boundingBox();
          expect(labelBox).not.toBeNull();
          for (const control of await controls.all()) {
            const controlBox = await control.boundingBox();
            expect(controlBox).not.toBeNull();
            const intersects = labelBox!.x < controlBox!.x + controlBox!.width
              && labelBox!.x + labelBox!.width > controlBox!.x
              && labelBox!.y < controlBox!.y + controlBox!.height
              && labelBox!.y + labelBox!.height > controlBox!.y;
            expect(intersects, `${person}: "${await label.innerText()}" overlaps "${await control.getAttribute('aria-label')}"`).toBe(false);
          }
        }
      }
    });
  }
}

test('the contact preview never opens the dialer or uses account allowance', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('/call-access/consume')) requests.push(request.url()); });
  await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Please log in.' } }));
  await page.goto('/monotapmain.html');
  const preview = page.getByRole('button', { name: 'Try the call button preview' });
  await preview.click();
  await expect(page.locator('.mt-circle-caption')).toHaveText('Preview complete. No call placed.');
  await preview.click();
  await expect(page.locator('.mt-circle-caption')).toHaveText('Preview only. No call will be placed.');
  expect(requests).toEqual([]);
  expect(new URL(page.url()).protocol).toMatch(/^https?:$/);
});
