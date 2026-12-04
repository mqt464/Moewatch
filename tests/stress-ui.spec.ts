import { test, expect } from '@playwright/test';
import { curated, type Anime } from '../src/catalog';

const titles = [
 'The Misfit of Demon King Academy: History’s Strongest Demon King Reincarnates and Goes to School with His Descendants',
 'NorthwindAnimationProductionInternational', '\u738b\u69d8\u30e9\u30f3\u30ad\u30f3\u30b0', 'J',
];
const worst: Anime[] = curated.map((anime, index) => ({
 ...anime, title: titles[index % titles.length], romaji: titles[index % titles.length],
 description: 'Aleksandra Wisniewska-Kowalczyk and Jo explore a changing world. '.repeat(30),
 cover: index % 2 ? '' : '/missing-stress-artwork.jpg', banner: '', episodes: index % 2 ? null : 1284,
 popularity: 1000000, studios: ['NorthwindAnimationProductionInternational'],
}));
const datasets = {
 worst, empty: [], one: worst.slice(0, 1),
 huge: Array.from({ length: 1000 }, (_, index) => ({ ...worst[index % worst.length], id: 900000 + index })),
} satisfies Record<string, Anime[]>;

for (const [name, anime] of Object.entries(datasets)) {
 test(`stress catalog: ${name} stays within a narrow viewport`, async ({ page }) => {
  await page.route('**/api/v1/**', route => {
   const path = new URL(route.request().url()).pathname;
   return path === '/api/v1/catalog' ? route.fulfill({ json: { anime } }) : route.abort();
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/browse');
  await expect(page.locator('.search-results')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('.poster')).toHaveCount(anime.length);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
 });
}

test('normal browsing ignores leftover audit URL parameters', async ({ page }) => {
 await page.route('**/api/v1/**', route => route.abort());
 await page.goto('/browse?uiStress=1&data=empty');
 await expect(page.locator('.search-results')).toHaveAttribute('aria-busy', 'false');
 await expect(page.getByRole('navigation', { name: 'UI stress data' })).toHaveCount(0);
 await expect(page.locator('.poster')).toHaveCount(curated.length);
});

test('touch settings inputs are at least 16px', async ({ browser }) => {
 const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
 const page = await context.newPage();
 await page.route('**/api/v1/**', route => route.abort());
 await page.goto('/settings/subtitles');
 const select = page.getByRole('combobox').first();
 await expect(select).toBeVisible();
 expect(await select.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(16);
 await context.close();
});
