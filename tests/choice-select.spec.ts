import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('settings dropdown supports selection, typeahead, disabled options and dismissal', async ({ page }) => {
  await page.goto('/tests/fixtures/settings-controls.html');
  const trigger = page.getByRole('combobox', { name: 'Dropdown', exact: true });
  await expect(page.getByRole('combobox', { name: 'Disabled dropdown' })).toBeDisabled();
  await trigger.focus();
  await page.keyboard.press('ArrowUp');
  const second = page.getByRole('option', { name: 'Second', exact: true });
  await expect(second).toBeFocused();
  await expect(page.getByRole('option', { name: 'Unavailable' })).toBeDisabled();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('value', 'second');
  await expect(trigger.locator('.text-motion > [aria-hidden], [data-text-motion=off]')).toContainText('Second');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.press('ArrowDown');
  await expect(second).toBeFocused();
  await page.keyboard.press('f');
  await expect(page.getByRole('option', { name: 'First', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('value', 'second');
  await expect(trigger.locator('.text-motion > [aria-hidden], [data-text-motion=off]')).toContainText('Second');
  await trigger.click();
  await page.getByRole('heading', { name: 'Settings controls' }).click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  await expect(second).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', { name: 'Multiple choices', exact: true })).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.click();
  const results = await new AxeBuilder({ page }).include('.settings-content').analyze();
  expect(results.violations).toEqual([]);
});

test('settings trigger closes its open menu on a second click', async ({ page }) => {
  await page.goto('/tests/fixtures/settings-controls.html');
  const trigger = page.getByRole('combobox', { name: 'Dropdown', exact: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('listbox')).toHaveCount(0);
  }
  await trigger.press('ArrowDown');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

for (const zoom of [1, 1.25]) test(`menus fit a narrow viewport and flip above a low trigger at ${zoom}x`, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 520 });
  await page.goto('/tests/fixtures/settings-controls.html');
  await page.evaluate(zoom => { document.documentElement.style.zoom = String(zoom); }, zoom);
  const trigger = page.getByRole('combobox', { name: 'Dropdown', exact: true });
  await trigger.evaluate(element => { element.style.position = 'fixed'; element.style.zIndex = '1000'; element.style.bottom = '12px'; element.style.right = '12px'; });
  await trigger.click();
  const menu = page.getByRole('listbox');
  await expect(menu).toBeVisible();
  const bounds = await menu.boundingBox();
  const anchor = await trigger.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375);
  expect(bounds!.y + bounds!.height).toBeLessThan(anchor!.y);
});
