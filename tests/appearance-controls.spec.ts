import { test, expect } from '@playwright/test';

test('normal dropdown supports selecting and deselecting several options', async ({ page }) => {
  await page.goto('/tests/fixtures/settings-controls.html');
  const trigger = page.getByRole('combobox', { name: 'Multiple choices' });
  await trigger.click();
  const list = page.getByRole('listbox');
  await expect(list).toHaveAttribute('aria-multiselectable', 'true');
  await list.getByRole('option', { name: 'Second' }).click();
  await expect(list).toBeVisible();
  await expect(list.getByRole('option', { name: 'First' })).toHaveAttribute('aria-selected', 'true');
  await expect(list.getByRole('option', { name: 'Second' })).toHaveAttribute('aria-selected', 'true');
  await list.getByRole('option', { name: 'First' }).click();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('value', 'second');
  await expect(trigger.locator('.text-motion > [aria-hidden], [data-text-motion=off]')).toContainText('Second');
});

test('home handles support keyboard and pointer reordering', async ({ page }) => {
  await page.goto('/tests/fixtures/settings-controls.html');
  const rows = page.locator('[data-home-section]');
  await page.getByRole('button', { name: 'Reorder Watching,' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toHaveAttribute('data-home-section', 'watching');
  const handle = page.getByRole('button', { name: 'Reorder Watching,' });
  const from = await handle.boundingBox();
  const target = await rows.nth(2).boundingBox();
  if (!from || !target) throw new Error('Missing drag bounds');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, target.y + target.height - 4, { steps: 10 });
  await page.mouse.up();
  await expect(rows.nth(2)).toHaveAttribute('data-home-section', 'watching');
  await page.getByRole('switch', { name: 'Show Watching' }).uncheck();
  await expect(page.getByRole('switch', { name: 'Show Watching' })).not.toBeChecked();
});
