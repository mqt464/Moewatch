import { test, expect, type Page, type Locator } from '@playwright/test';

async function fadesFor(page: Page, viewport: Locator) {
  await expect(viewport).toHaveAttribute('id', /.+/);
  const id = await viewport.getAttribute('id');
  return page.locator('[data-scroll-overlay]').filter({ has: page.locator(`[role=scrollbar][aria-controls="${id}"]`) });
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('group', { name: 'Featured carousel', exact: true })).toBeVisible();
});

test('document fades follow top, middle, and bottom without intercepting input', async ({ page }) => {
  const fades = await fadesFor(page, page.locator('html'));
  await expect(fades.locator('[data-edge=top]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '1');
  await expect(fades.locator('[data-edge=top]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '1');
  await expect(fades).toHaveCSS('pointer-events', 'none');
  await page.evaluate(() => window.scrollTo(0, 200));
  await expect(fades.locator('[data-edge=top]')).toHaveCSS('opacity', '1');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '1');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(fades.locator('[data-edge=top]')).toHaveCSS('opacity', '1');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '0');
});

test('horizontal rails fade only edges with more content', async ({ page }) => {
  const frame = page.locator('.scroll-frame').filter({ has: page.getByRole('group', { name: 'Featured carousel', exact: true }) });
  const rail = frame.locator('.carousel-rail');
  const fades = await fadesFor(page, frame.locator('.scroll-area'));
  await expect(fades.locator('[data-edge=left]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=right]')).toHaveCSS('opacity', '1');
  await expect(fades.locator('[data-edge=top]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '0');
  await rail.evaluate(element => { element.style.scrollSnapType = 'none'; element.scrollLeft = 100; });
  await expect(fades.locator('[data-edge=left]')).toHaveCSS('opacity', '1');
  await expect(fades.locator('[data-edge=right]')).toHaveCSS('opacity', '1');
  await rail.evaluate(element => { element.scrollLeft = element.scrollWidth; });
  await expect(fades.locator('[data-edge=right]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=right]')).toHaveCSS('opacity', '0');
  await rail.evaluate(element => { while (element.children.length > 1) element.lastElementChild!.remove(); });
  await expect(fades.locator('[data-edge=left]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=right]')).toHaveCSS('opacity', '0');
});

test('reusable area adapts vertical fades to scrolling, resizing, and content changes', async ({ page }) => {
  const frame = page.locator('.scroll-frame').filter({ has: page.getByRole('group', { name: 'Featured carousel', exact: true }) });
  const rail = frame.locator('.carousel-rail');
  const fades = await fadesFor(page, frame.locator('.scroll-area'));
  await rail.evaluate(element => {
    element.style.cssText = 'display: block; height: 150px; scroll-snap-type: none';
  });
  await expect(fades.locator('[data-edge=top]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '1');
  await rail.evaluate(element => { element.scrollTop = 100; });
  await expect(fades.locator('[data-edge=top]')).toHaveCSS('opacity', '1');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '1');
  await rail.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '0');
  await rail.evaluate(element => {
    const content = document.createElement('div');
    content.style.height = '300px';
    element.append(content);
  });
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '1');
  await rail.evaluate(element => { element.style.height = `${element.scrollHeight + 100}px`; });
  await expect(fades.locator('[data-edge=top]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '0');
});

test('no document overflow means no fades, including after content changes', async ({ page }) => {
  await page.addStyleTag({ content: 'main, .header, .footer { display: none !important; }' });
  const fades = await fadesFor(page, page.locator('html'));
  await expect(fades.locator('[data-edge=top]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '0');
  await page.evaluate(() => {
    const content = document.createElement('div');
    content.id = 'scroll-content-fixture';
    content.style.height = '2000px';
    document.body.append(content);
  });
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '1');
  await page.locator('#scroll-content-fixture').evaluate(element => element.remove());
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('opacity', '0');
});

test('mobile settings navigation uses the same adaptive fades', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/settings');
  const frame = page.locator('.settings-sidebar .scroll-frame');
  const viewport = frame.locator('.scroll-area');
  const fades = await fadesFor(page, frame.locator('.scroll-area'));
  await expect(fades.locator('[data-edge=left]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=right]')).toHaveCSS('opacity', '1');
  await viewport.evaluate(element => { element.scrollLeft = element.scrollWidth; });
  await expect(fades.locator('[data-edge=left]')).toHaveCSS('opacity', '1');
  await expect(fades.locator('[data-edge=right]')).toHaveCSS('opacity', '0');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(fades.locator('[data-edge=left]')).toHaveCSS('opacity', '0');
  await expect(fades.locator('[data-edge=right]')).toHaveCSS('opacity', '0');
});

test('fades respect reduced motion and forced colors', async ({ page }) => {
  const fades = await fadesFor(page, page.locator('html'));
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('transition-duration', '0s');
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(fades).toHaveCSS('display', 'none');
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await expect(fades).not.toHaveCSS('display', 'none');
  await expect(fades.locator('[data-edge=bottom]')).not.toHaveCSS('transition-duration', '0s');
  await page.evaluate(() => { document.documentElement.dataset.reduceMotion = 'true'; });
  await expect(fades.locator('[data-edge=bottom]')).toHaveCSS('transition-duration', '0s');
});



