import { chromium } from 'playwright';

const url = process.env.HUSHVAULT_WEB_URL ?? 'http://127.0.0.1:4173/';
const password = 'headless test password';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 420, height: 820 } });
const errors = [];
const dialogs = [];
page.on('pageerror', error => errors.push(error.message));
page.on('dialog', async dialog => {
  dialogs.push(dialog.message());
  await dialog.dismiss();
});

try {
  await page.goto(url, { waitUntil: 'networkidle' });
  if ((await page.title()) !== 'HushVault')
    throw new Error('Unexpected web page title');
  await page.getByRole('button', { name: 'Get Started', exact: true }).click();
  await page.getByPlaceholder('Enter your password').fill('Anshuman');
  await page.getByPlaceholder('Repeat your password').fill('Anshuman');
  await page.getByRole('button', { name: 'Create Vault', exact: true }).click();
  await page
    .getByText('Use at least 10 characters.', { exact: true })
    .waitFor();

  await page.getByPlaceholder('Enter your password').fill(password);
  await page.getByPlaceholder('Repeat your password').fill(password);
  await page.getByRole('button', { name: 'Create Vault', exact: true }).click();
  await page.getByText('Your Vault', { exact: true }).waitFor();

  await page
    .getByRole('button', { name: 'Settings', exact: true })
    .first()
    .click({
      force: true,
    });
  await page.waitForTimeout(500);
  await page.getByText('Storage', { exact: true }).waitFor();
  await page
    .locator('button')
    .filter({ hasText: 'Cloud Backup' })
    .click({ force: true });
  await page.waitForTimeout(300);
  await page.getByText('Cloud Storage', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Back', exact: true }).click({
    force: true,
  });
  await page.getByText('Storage', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.waitForTimeout(300);
  await page.getByText('Your Vault', { exact: true }).waitFor();

  await page.getByRole('button', { name: 'Lock vault', exact: true }).click({
    force: true,
  });
  await page.waitForTimeout(300);
  await page.getByText('Vault Locked', { exact: true }).waitFor();

  await page.getByPlaceholder('Enter your password').fill(password);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click({
    force: true,
  });
  await page.getByText('Your Vault', { exact: true }).waitFor();

  const chooserPromise = page.waitForEvent('filechooser');
  await page
    .getByRole('button', { name: 'Import Media', exact: true })
    .first()
    .click({
      force: true,
    });
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'headless.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await page
    .getByText('headless.png', { exact: true })
    .waitFor({ timeout: 15000 });

  const scrollResult = await page.evaluate(() => {
    const elements = [
      document.documentElement,
      document.body,
      ...document.querySelectorAll('*'),
    ];
    const scrollable = elements.filter(
      element => element.scrollHeight > element.clientHeight + 1,
    );
    for (const element of scrollable) {
      element.scrollTop = element.scrollHeight;
    }
    return {
      scrollableCount: scrollable.length,
      maxScroll: Math.max(0, ...scrollable.map(element => element.scrollTop)),
    };
  });
  if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
  console.log(
    JSON.stringify({
      title: await page.title(),
      shortPassword: 'passed',
      createUnlock: 'passed',
      settings: 'passed',
      lockUnlock: 'passed',
      import: 'passed',
      dialogs,
      scroll: scrollResult,
    }),
  );
} finally {
  await browser.close();
}
