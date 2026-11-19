import { expect, test } from '@playwright/test';

const entry = '/monotapmain.html';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('monotap.theme.rules.v1') === null) localStorage.setItem('monotap.theme.rules.v1', 'light');
  });
  await page.route('**/api/auth/session', route => route.fulfill({ status: 401, json: { error: 'Please log in.' } }));
  await page.route('**/downloads.json', route => route.fulfill({ json: { android: false } }));
});

test('the canonical design stays minimal and contact selection clears the call preview', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const url of [entry, entry + '?edition=palette']) {
    await page.goto(url);
    await expect(page.locator('.mt-circle-scene')).toBeVisible();
    await expect(page.locator('.mt-device')).toHaveCount(0);
  }
  const call = page.getByRole('button', { name: 'Try the call button preview', exact: true });
  for (const person of ['Family', 'Friend', 'Your person']) {
    const contact = page.getByRole('button', { name: `Choose ${person} in preview`, exact: true });
    await contact.click();
    await expect(contact).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.mt-circle-person-name')).toHaveText(person);
    await expect(call).toHaveAttribute('aria-pressed', 'false');
    await expect(call).toContainText(person === 'Your person' ? 'Call your person' : `Call ${person}`);
    await call.focus();
    await page.keyboard.press('Space');
    await expect(call).toHaveAttribute('aria-pressed', 'true');
    await expect(call).toContainText('You’ve got this');
  }
  expect(errors).toEqual([]);
});

test('reduced motion keeps controls still while selection and calls remain usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(entry);
  const contact = page.getByRole('button', { name: 'Choose Friend in preview', exact: true });
  const still = await contact.evaluate(element => {
    const style = getComputedStyle(element);
    return { transform: style.transform, translate: style.translate, scale: style.scale };
  });
  await contact.hover();
  expect(await contact.evaluate(element => {
    const style = getComputedStyle(element);
    return { transform: style.transform, translate: style.translate, scale: style.scale };
  })).toEqual(still);
  await contact.click();
  await expect(page.locator('.mt-circle-person-name')).toHaveText('Friend');
  await page.getByRole('button', { name: 'Try the call button preview', exact: true }).click();
  await expect(page.getByText('You’ve got this', { exact: true })).toBeVisible();
  expect(await page.locator('.mt-circle-scene').evaluate(element => element.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length)).toBe(0);
});

test('text follows reversible scrolling and respects reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(entry);
  const hero = page.locator('.mt-hero');
  const chapter = page.locator('.mt-chapter-top');
  const line = chapter.locator('h2 span').last();
  const unmasked = () => line.evaluate(element => {
    const path = getComputedStyle(element).clipPath;
    return path === 'none' || path.startsWith('inset(') && path.match(/-?[\d.]+/g)!.every(value => Number(value) <= 0);
  });
  await expect(chapter).toHaveClass(/mt-reveal/);
  await expect(chapter).not.toHaveClass(/mt-visible/);
  await expect(line).toHaveCSS('clip-path', /100%/);
  await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }));
  await expect.poll(() => hero.evaluate(element => Number(getComputedStyle(element).getPropertyValue('--hero-scroll')))).toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => hero.evaluate(element => Number(getComputedStyle(element).getPropertyValue('--hero-scroll')))).toBe(0);
  await chapter.scrollIntoViewIfNeeded();
  await expect(chapter).toHaveClass(/mt-visible/);
  await expect.poll(unmasked).toBe(true);
  await expect(chapter).toHaveCSS('opacity', '1');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }));
  await expect.poll(() => hero.evaluate(element => Number(getComputedStyle(element).getPropertyValue('--hero-scroll')))).toBe(0);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('A little tap.');
  await expect(chapter).toHaveCSS('opacity', '1');
  await expect.poll(unmasked).toBe(true);
});

test('the title has one cursor, retains spaces and stays visible after returning', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(entry);
  const title = page.getByRole('heading', { name: 'A little tap. A lot of peace of mind.', exact: true });
  const line = page.locator('.mt-tap-line');
  const copy = line.locator('.mt-type-copy');
  const appeared = () => copy.evaluate(element => {
    const path = getComputedStyle(element).clipPath;
    return path === 'none' || path.startsWith('inset(') && path.match(/-?[\d.]+/g)!.every(value => Number(value) <= 0);
  });
  await expect(title).toBeVisible();
  await expect(line).toHaveText('A little tap.');
  await expect(line.locator('.mt-glyph')).toHaveCount(0);
  expect(await line.evaluate(element => {
    const cursor = getComputedStyle(element, '::after');
    return { content: cursor.content, width: cursor.width, animation: cursor.animationName };
  })).toEqual({ content: '""', width: '2px', animation: 'mt-single-cursor' });
  expect(await copy.evaluate(element => {
    const text = element.firstChild!;
    const range = document.createRange();
    range.setStart(text, 1);
    range.setEnd(text, 2);
    return range.getBoundingClientRect().width;
  })).toBeGreaterThan(0);
  await expect.poll(appeared).toBe(true);
  const width = (await line.boundingBox())!.width;

  await page.evaluate(() => window.scrollTo({ top: 1000, behavior: 'instant' }));
  await expect.poll(appeared).toBe(true);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(appeared).toBe(true);
  expect((await line.boundingBox())!.width).toBe(width);
  await expect.poll(appeared).toBe(true);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: 'instant' }));
  await expect.poll(appeared).toBe(true);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(title).toBeVisible();
  await expect(line).toHaveText('A little tap.');
  await expect.poll(appeared).toBe(true);
  const bounds = await copy.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
  expect(await line.evaluate(element => getComputedStyle(element, '::after').content)).toBe('none');
});

test('sample location and tier previews explain access without requesting location or calls', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('/call-access/consume')) requests.push(request.url()); });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: () => { throw new Error('Preview requested a real location'); } } });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(entry);
  await page.getByRole('button', { name: 'Choose Friend in preview', exact: true }).click();
  await page.getByRole('button', { name: 'Try the call button preview', exact: true }).click();
  await page.getByRole('link', { name: 'See the sample report' }).click();
  const report = page.locator('.mt-location-report');
  await expect(report.getByRole('heading')).toHaveText('Sample report received.');
  await expect(report.locator('dd').nth(1)).toHaveText('Location allowed');
  await expect(report).toContainText('14.58000, 121.10000');
  await page.getByRole('button', { name: 'Network fallback', exact: true }).click();
  await expect(report).toContainText('203.0.113.23');
  await expect(report).toContainText('Location declined');
  await expect(page.locator('.mt-location-map')).toHaveClass(/mt-location-map-network/);
  await expect(report).toContainText('no call or location request');
  await page.getByRole('button', { name: 'Device location', exact: true }).click();
  await expect(report).toContainText('about 20 m');
  const tiers = page.getByRole('group', { name: 'Preview account tier' });
  for (const [name, count] of [['Pro', '10'], ['Ultra', '30'], ['Free', '02']]) {
    await tiers.getByRole('button', { name, exact: true }).click();
    await expect(page.locator('.mt-tier-count > strong')).toHaveText(count);
    await expect(tiers.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.locator('.mt-tier-preview')).toContainText('Payments aren’t enabled yet.');
  expect(requests).toEqual([]);
});

for (const width of [320, 390, 768, 1440]) {
  test(`minimal layout stays within ${width}px and uses no blur in either theme`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const theme of ['light', 'dark']) {
      await page.goto(entry);
      await page.evaluate(mode => localStorage.setItem('monotap.theme.rules.v1', mode), theme);
      await page.reload();
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.locator('.mt-circle-scene').scrollIntoViewIfNeeded();
      const bounds = await page.locator('.mt-circle-scene, .mt-circle-call, .mt-circle-person').evaluateAll(elements => elements.map(element => {
        const box = element.getBoundingClientRect();
        return { left: box.left, right: box.right };
      }));
      for (const box of bounds) {
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(width);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const blurred = await page.evaluate(() => Array.from(document.querySelectorAll('*')).flatMap(element => {
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        const visible = box.width > 0 && box.height > 0 && style.visibility !== 'hidden';
        const filters = [style.filter, getComputedStyle(element, '::before').filter, getComputedStyle(element, '::after').filter];
        if (filters.some(value => value.includes('blur(')) || visible && style.backdropFilter.includes('blur(')) return [element.className.toString()];
        return [];
      }));
      expect(blurred).toEqual([]);
    }
  });
}
