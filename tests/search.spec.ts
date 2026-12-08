import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
});

test('search restores submitted filters and unfinished text after switching tabs', async ({ page }) => {
  await page.goto('/browse');
  await page.getByRole('searchbox').fill('Cowboy');
  await page.getByRole('searchbox').press('Enter');
  await page.getByRole('button', { name: 'Sci-Fi', exact: true }).click();
  await expect(page.locator('.poster')).toHaveCount(1);
  await page.getByRole('searchbox').fill('Next search');
  await page.getByRole('navigation').getByRole('link', { name: 'My List' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Search', exact: true }).click();
  await expect(page).toHaveURL(/search=Cowboy&genre=Sci-Fi/);
  await expect(page.getByRole('searchbox')).toHaveValue('Next search');
  await expect(page.getByRole('button', { name: 'Sci-Fi', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.poster')).toHaveCount(1);
  await expect(page.locator('.poster h3')).toHaveText('Cowboy Bebop');
  await page.getByRole('button', { name: 'All anime', exact: true }).click();
  await page.getByRole('searchbox').fill('');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(page.locator('.poster')).toHaveCount(8);
});

for (const discover of [false, true]) for (const reduced of [false, true]) test((discover ? 'Discover: ' : 'Search: ') + 'poster metadata reuses detail badges and reveals as one group, reduced motion: ' + reduced, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const { default: curated } = await import('../src/curated.json', { with: { type: 'json' } });
  const titles = [
    { ...curated[0], status: 'RELEASING', popularity: 12500 },
    { ...curated[1], status: 'NOT_YET_RELEASED', year: 0, score: 0, episodes: null, popularity: 0 },
  ];
  await page.addInitScript(anime => {
    localStorage.setItem('moewatch-library-v1', JSON.stringify({ saved: [anime], progress: [], statuses: { [anime.id]: 'PLANNING' } }));
  }, titles[0]);
  await page.route('**/api/v1/catalog?**', route => route.fulfill({ json: { anime: titles } }));
  await page.goto(discover ? '/' : '/browse');
  const results = page.locator(discover ? '.catalog-row[aria-label="Trending"]' : '.search-results');
  await expect(results.locator('[skullet-loading]')).toHaveCount(0);
  const posters = results.locator('.poster');
  await expect(posters).toHaveCount(2);
  const first = posters.first();
  const reveal = first.locator('.poster-metadata-reveal > .metadata-chip').first();
  await expect(first.locator('.metadata-status')).toHaveText('Planning');
  await expect(reveal).toBeHidden();
  await expect(posters.nth(1).locator('.metadata-chip')).toHaveCount(0);
  await expect(posters.locator('p')).toHaveCount(0);
  await expect(first.getByText('Airing', { exact: true })).toHaveCount(0);
  for (const width of [1440, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await first.locator('.poster-link').hover();
    await expect(reveal).toHaveCSS('opacity', '1');
    await expect(first.locator('.poster-metadata-reveal > .metadata-chip')).toHaveClass([
      'metadata-chip metadata-rating', 'metadata-chip metadata-popularity', 'metadata-chip metadata-episodes', 'metadata-chip metadata-year',
    ]);
    await expect(first.locator('.poster-top-shade')).toHaveCSS('opacity', '1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await first.evaluate((poster, discover) => {
      const metadata = poster.querySelector('.poster-metadata')!.getBoundingClientRect();
      const shade = poster.querySelector('.poster-top-shade')!.getBoundingClientRect();
      const badges = Array.from(poster.querySelectorAll('.metadata-chip')).map(badge => badge.getBoundingClientRect());
      return Math.abs(shade.bottom - metadata.bottom - 32) < 1 && (discover || new Set(badges.map(rect => rect.top)).size < badges.length);
    }, discover)).toBe(true);
    expect(await first.evaluate(poster => {
      const cover = poster.querySelector('.poster-image')!.getBoundingClientRect();
      return Array.from(poster.querySelectorAll('.metadata-chip')).every(badge => {
        const rect = badge.getBoundingClientRect();
        return rect.left >= cover.left + 7 && rect.right <= cover.right - 7 && rect.bottom <= cover.bottom;
      });
    })).toBe(true);
    await page.mouse.move(0, 0);
    await expect(reveal).toBeHidden();
    await expect(reveal).toHaveCSS('opacity', '0');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await first.locator('.poster-link').hover();
  await page.mouse.move(0, 0);
  await first.locator('.poster-link').hover();
  await expect(reveal).toHaveCSS('opacity', '1');
  const accessibility = await new AxeBuilder({ page }).include(discover ? '.home-content' : '.browse-page').analyze();
  expect(accessibility.violations.filter(violation => ['serious', 'critical'].includes(violation.impact || ''))).toEqual([]);
  await page.screenshot({ path: 'test-results/' + (discover ? 'discover' : 'search') + '-metadata-hover-' + reduced + '.png', fullPage: true });
  await page.mouse.move(0, 0);
  await page.keyboard.press('Tab');
  await first.locator('.poster-link').focus();
  await expect(reveal).toHaveCSS('opacity', '1');
  await expect(reveal).toHaveCSS('transition-duration', '0s');
});

for (const touch of [false, true]) test.describe('category row, touch: ' + touch, () => {
  test.use({ hasTouch: touch, isMobile: touch, viewport: touch ? { width: 375, height: 812 } : { width: 1440, height: 900 } });
  test('categories stay in one row and keep selection, focus and accessible states', async ({ page }) => {
    await page.goto('/browse');
    const row = page.getByRole('group', { name: 'Anime categories' });
    const all = row.getByRole('button', { name: 'All anime', exact: true });
    const fantasy = row.getByRole('button', { name: 'Fantasy', exact: true });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Filters', exact: true })).toHaveCount(0);
    await expect(page.getByRole('search').getByRole('button')).toHaveCount(0);
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    await fantasy.click();
    await expect(fantasy).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toHaveAttribute('aria-pressed', 'false');
    await expect(row.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(page).toHaveURL(/genre=Fantasy/);
    expect(await row.getByRole('button').evaluateAll(buttons => new Set(buttons.map(button => button.getBoundingClientRect().top)).size)).toBe(1);
    const sizes = await row.getByRole('button').evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().height));
    expect(sizes.every(height => height >= 44)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Tab');
    await all.focus();
    await page.keyboard.press('Enter');
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toBeFocused();
    await expect(all).toHaveCSS('transition-duration', '0s');
    await expect(page).toHaveURL('/browse');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fantasy.click();
    await expect(fantasy).toHaveCSS('transform', 'none');
    await expect(fantasy).toHaveCSS('transition-duration', '0s');
    const accessibility = await new AxeBuilder({ page }).include('.browse-intro').analyze();
    expect(accessibility.violations.filter(violation => ['serious', 'critical'].includes(violation.impact || ''))).toEqual([]);
    await page.screenshot({ path: 'test-results/search-categories-' + touch + '.png', fullPage: true });
  });
});
