import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const directory = path.dirname(fileURLToPath(import.meta.url));
const scenes = JSON.parse(await fs.readFile(path.join(directory, 'artboard-scenes.json'), 'utf8'));
const executablePath = process.env.MONOTAP_BROWSER_PATH;
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const results = [];
try {
  for (const board of scenes.artboards) {
    const page = await browser.newPage({ viewport: { width: board.width, height: board.height }, deviceScaleFactor: 1 });
    const svg = await fs.readFile(path.join(directory, `${board.filename}.svg`), 'utf8');
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0}svg{display:block}</style></head><body>${svg}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const check = await page.evaluate(() => ({
      fontLoaded: document.fonts.check('16px Manrope'),
      outOfBoundsText: [...document.querySelectorAll('svg text')].flatMap(node => {
        const bounds = node.getBoundingClientRect();
        return bounds.left < -1 || bounds.top < -1 || bounds.right > window.innerWidth + 1 || bounds.bottom > window.innerHeight + 1
          ? [{ text: node.textContent, left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom }]
          : [];
      })
    }));
    await page.screenshot({ path: path.join(directory, `${board.filename}.png`), fullPage: false });
    results.push({ artboard: board.filename, width: board.width, height: board.height, ...check });
    await page.close();
  }
} finally {
  await browser.close();
}
await fs.writeFile(path.join(directory, 'preview-verification.json'), JSON.stringify({ renderer: executablePath ? 'Playwright with provided Chromium browser' : 'Playwright Chromium', results }, null, 2));
console.log(JSON.stringify(results, null, 2));
