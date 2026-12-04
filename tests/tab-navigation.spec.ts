import { test, expect } from '@playwright/test';

test('main tabs respond without full-page transition overhead', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/api/v1/**', route => route.abort());
  await page.addInitScript(() => {
    const original = document.startViewTransition.bind(document);
    document.startViewTransition = (...args) => {
      document.documentElement.dataset.tabTransition = 'started';
      return original(...args);
    };
  });
  await page.goto('/');
  for (const [name, path] of [['Search', '/browse'], ['My List', '/list'], ['Discover', '/']]) {
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(page.locator('html')).not.toHaveAttribute('data-tab-transition', 'started');
  }
});
