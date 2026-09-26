import { chromium } from 'playwright';
import path from 'node:path';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`file://${path.resolve('docs/guide.html')}`);
const title = await page.title();
const sections = await page.locator('section').count();
const before = await page.evaluate(() => ({
  height: document.documentElement.scrollHeight,
  y: window.scrollY,
}));
await page.evaluate(() =>
  window.scrollTo({
    top: document.documentElement.scrollHeight,
    behavior: 'instant',
  }),
);
const after = await page.evaluate(() => window.scrollY);
await browser.close();
if (title !== 'HushVault guide') throw new Error(`Unexpected title: ${title}`);
if (sections < 6)
  throw new Error(`Expected six guide sections, got ${sections}`);
if (before.height <= before.y || after <= before.y)
  throw new Error('The guide did not scroll');
console.log(
  `headless guide passed: title=${title}, sections=${sections}, scroll=${before.y}->${after}`,
);
