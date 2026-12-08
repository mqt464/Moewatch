import { test, expect } from '@playwright/test';
test('hero dots switch titles and links and respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/v1/**', route => route.abort());
  await page.goto('/');
  const dots = page.getByRole('group', { name: 'Choose featured anime' });
  await expect(dots).toBeVisible();
  const second = dots.locator('button[aria-pressed]').nth(1);
  const title = (await second.getAttribute('aria-label'))!.replace('Show ', '');
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.hero h1')).toHaveText(title);
  await expect(dots.getByRole('button', { name: /featured slideshow/ })).toHaveCount(0);
  const href = await page.locator('.hero').getByRole('link', { name: 'Details', exact: true }).getAttribute('href');
  expect(href).toMatch(/^\/anime\/\d+$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dots).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('hero progress pauses on hover and resumes when the mouse leaves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/v1/**', route => route.abort());
  await page.goto('/');
  const hero = page.locator('.hero');
  const fill = page.locator('[aria-pressed="true"] .hero-dot-fill');
  await expect(fill).toBeVisible();
  await hero.hover();
  await expect.poll(() => fill.evaluate(el => el.getAnimations()[0]?.playState)).toBe('paused');
  await page.mouse.move(0, 790);
  await expect.poll(() => fill.evaluate(el => el.getAnimations()[0]?.playState)).toBe('running');
});
