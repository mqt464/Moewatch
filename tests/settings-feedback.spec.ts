import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => { await page.route('**/api/v1/**', route => route.abort()); });

test('reset confirmation is cancellable, focuses Cancel, and only resets after confirmation', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('moewatch-settings-v1', JSON.stringify({ subtitleSize: 150 })));
  await page.goto('/settings/data');
  const trigger = page.getByRole('button', { name: 'Reset', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Reset settings?' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('moewatch-settings-v1')!).subtitleSize)).toBe(150);
  await trigger.click();
  expect((await new AxeBuilder({ page }).include('.settings-confirmation').analyze()).violations).toEqual([]);
  await dialog.getByRole('button', { name: 'Reset settings', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Settings reset.' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('moewatch-settings-v1')!).subtitleSize)).toBe(100);
});

test('valid backups wait for confirmation before changing settings', async ({ page }) => {
  await page.goto('/settings/data');
  const file = { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ version: 1, library: { saved: [], progress: [] }, preferences: { subtitleSize: 150 } })) };
  const upload = page.getByLabel('Backup file');
  await upload.setInputFiles(file);
  const dialog = page.getByRole('dialog', { name: 'Restore backup?' });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('moewatch-settings-v1')!).subtitleSize)).toBe(100);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await upload.setInputFiles(file);
  await dialog.getByRole('button', { name: 'Restore backup', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Backup restored.' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('moewatch-settings-v1')!).subtitleSize)).toBe(150);
});

test('copy feedback retries a failed clipboard write and returns to Copy without changing width', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    let attempts = 0;
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => {
      if (++attempts === 1) throw new Error('Clipboard denied');
      document.documentElement.dataset.copiedText = text;
    } } });
  });
  await page.goto('/settings/about');
  const button = page.getByRole('button', { name: 'Copy', exact: true });
  const width = (await button.boundingBox())!.width;
  await button.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not copy.' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry copy' }).click();
  const copied = page.getByRole('button', { name: 'Copied', exact: true });
  await expect(copied).toBeVisible();
  expect((await copied.boundingBox())!.width).toBeCloseTo(width, 1);
  expect(await page.evaluate(() => document.documentElement.dataset.copiedText)).toMatch(/^Moewatch /);
  await page.clock.fastForward(2100);
  await expect(button).toBeVisible();
});

test('sync errors and retry stay on the AniList sync row', async ({ page }) => {
  let failed = true;
  await page.route('**/api/v1/account', route => route.fulfill({ json: { configured: true, user: { id: 42, name: 'Test', avatar: '' } } }));
  await page.route('**/api/v1/account/list', route => route.fulfill(failed ? { status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Could not connect to AniList.' } } } : { json: { entries: [] } }));
  await page.goto('/settings/account');
  const row = page.locator('.setting-row').filter({ hasText: 'Sync AniList' });
  await expect(row.getByRole('alert')).toContainText('Could not connect to AniList.');
  failed = false;
  await row.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(row.getByRole('status')).toContainText('Synced just now.');
  await expect(row.getByRole('button', { name: 'Synced', exact: true })).toBeEnabled();
});
