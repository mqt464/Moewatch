import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.goto('/');
});

test('page indicator fades completely, reveals on hover, drags and supports keys', async ({ page }) => {
  const bar = page.getByRole('region', { name: 'Scroll controls' }).getByRole('scrollbar', { name: 'Page scroll', exact: true });
  await expect(bar).toHaveCSS('opacity', '0');
  expect(await page.evaluate(() => innerWidth - document.documentElement.clientWidth)).toBe(0);
  await page.mouse.move(1438, 100);
  await expect(bar).toHaveCSS('opacity', '1');
  const bounds = await bar.locator('span').boundingBox();
  await page.mouse.move(bounds!.x + 2, bounds!.y + 10);
  await page.mouse.down();
  await page.mouse.move(bounds!.x + 2, bounds!.y + 110);
  await page.mouse.up();
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await bar.focus();
  await page.keyboard.press('End');
  await expect.poll(() => page.evaluate(() => Math.abs(scrollY + innerHeight - document.documentElement.scrollHeight))).toBeLessThan(2);
  await bar.evaluate(element => (element as HTMLElement).blur());
  await page.mouse.move(300, 300);
  await expect(bar).toHaveCSS('opacity', '0');
});

test('dynamic containers get the same indicators and boundary-aware fades', async ({ page }) => {
  await page.evaluate(() => {
    const container = document.createElement('div');
    container.id = 'scroll-fixture';
    container.setAttribute('aria-label', 'Fixture');
    container.style.cssText = 'position:fixed;left:100px;top:100px;width:300px;height:200px;overflow:auto;background:rgb(30, 20, 40);z-index:10';
    container.innerHTML = '<div style="width:900px;height:800px"></div>';
    document.body.append(container);
  });
  const bar = page.getByRole('scrollbar', { name: 'Fixture', exact: true });
  const horizontal = page.getByRole('scrollbar', { name: 'Fixture horizontal', exact: true });
  await expect(bar).toBeAttached();
  await page.locator('#scroll-fixture').evaluate(element => { element.inert = true; });
  await expect(bar).toHaveCount(0);
  await page.locator('#scroll-fixture').evaluate(element => { element.inert = false; });
  await expect(bar).toBeAttached();
  const layer = bar.locator('..');
  await expect(layer.locator('[data-edge=top]')).toHaveCSS('opacity', '0');
  await expect(layer.locator('[data-edge=bottom]')).toHaveCSS('height', '32px');
  await expect(layer).toHaveCSS('--scroll-background', 'rgb(30, 20, 40)');
  await page.locator('#scroll-fixture').evaluate(element => { element.scrollTop = 100; element.scrollLeft = 100; });
  await expect(bar).toHaveCSS('opacity', '1');
  await expect(horizontal).toHaveCSS('opacity', '1');
  await expect(layer.locator('[data-edge=top]')).toHaveCSS('height', '16px');
  await page.mouse.move(800, 500);
  await expect(bar).toHaveCSS('opacity', '0');
  await page.locator('#scroll-fixture').evaluate(element => { element.scrollTop = 10000; element.scrollLeft = 10000; });
  await expect(layer.locator('[data-edge=bottom]')).toHaveCSS('opacity', '0');
  await expect(layer.locator('[data-edge=right]')).toHaveCSS('opacity', '0');
});

test('inserting an earlier scroller preserves focus and skips unrelated subtrees', async ({ page }) => {
  await page.evaluate(() => {
    const fixture = document.createElement('div');
    fixture.setAttribute('aria-label', 'Second');
    fixture.style.cssText = 'position:fixed;width:100px;height:100px;overflow:auto';
    fixture.innerHTML = '<div style="height:500px"></div>';
    document.body.append(fixture);
  });
  const second = page.getByRole('scrollbar', { name: 'Second', exact: true });
  await second.focus();
  const id = await second.getAttribute('aria-controls');
  const reads = await page.evaluate(async id => {
    const fixture = document.getElementById(id!)!;
    const unrelated = fixture.firstElementChild;
    const original = window.getComputedStyle;
    let count = 0;
    window.getComputedStyle = (element, pseudo) => {
      if (element === unrelated) count++;
      return original(element, pseudo);
    };
    try {
      const earlier = fixture.cloneNode(true) as HTMLElement;
      earlier.removeAttribute('id');
      earlier.setAttribute('aria-label', 'First');
      fixture.before(earlier);
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      return count;
    } finally { window.getComputedStyle = original; }
  }, id);
  await expect(page.getByRole('scrollbar', { name: 'First', exact: true })).toBeAttached();
  await expect(second).toBeFocused();
  await expect(second).toHaveAttribute('aria-controls', id!);
  expect(reads).toBe(0);
});

test('modal dialogs retain working overlays in the top layer', async ({ page }) => {
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Fixture dialog');
    dialog.style.cssText = 'width:300px;height:200px;overflow:auto';
    dialog.innerHTML = '<div style="height:900px"></div>';
    document.body.append(dialog);
    dialog.showModal();
  });
  const dialog = page.getByRole('dialog');
  const bar = dialog.getByRole('scrollbar', { name: 'Fixture dialog', exact: true });
  await expect(bar).toBeAttached();
  await bar.focus();
  await page.keyboard.press('End');
  await expect.poll(() => dialog.evaluate(element => element.scrollTop)).toBeGreaterThan(500);
});

test('scrolling uses cached overlay geometry while updating the thumb and fades', async ({ page }) => {
  // Isolate scrolling from artwork completing and invalidating page layout.
  await page.route('**/*', route => route.request().resourceType() === 'image' ? route.abort() : route.fallback());
  await page.reload();
  await expect(page.getByRole('group', { name: 'Featured carousel', exact: true })).toBeVisible();
  await page.evaluate(async () => {
    await Promise.all([...document.images].map(image => {
      image.loading = 'eager';
      return image.decode().catch(() => {}); // Aborted images also settle.
    }));
    await document.fonts.ready;
  });
  await page.evaluate(() => {
    const container = document.createElement('div');
    container.id = 'scroll-performance-fixture';
    container.setAttribute('aria-label', 'Scroll performance');
    container.style.cssText = 'position:fixed;left:100px;top:100px;width:300px;height:200px;overflow:auto';
    container.innerHTML = '<div style="width:900px;height:800px"></div>';
    document.body.append(container);
  });
  const bar = page.getByRole('scrollbar', { name: 'Scroll performance horizontal', exact: true });
  await expect(bar).toHaveAttribute('aria-valuemax', '600');
  await expect.poll(() => page.locator('#scroll-performance-fixture').evaluate(async element => {
    // Let initial discovery and resize notifications finish before measuring scrolling.
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    const original = element.getBoundingClientRect;
    let measurements = 0;
    element.getBoundingClientRect = function() { measurements++; return original.call(this); };
    try {
      for (const left of [5, 10, 100]) {
        element.scrollLeft = left;
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      }
      return measurements;
    } finally { element.getBoundingClientRect = original; }
  })).toBe(0);
  await expect(bar).toHaveAttribute('aria-valuenow', '100');
  const fade = bar.locator('..').locator('[data-edge=left]');
  await expect(fade).toHaveCSS('width', '20px');
  await expect(fade).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
});

test('high contrast restores native scrollbars and hides overlays', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'auto');
  await expect(page.getByRole('scrollbar', { name: 'Page scroll', exact: true })).toBeHidden();
});

test('hover stays revealed until exit and reduced motion removes transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const bar = page.getByRole('scrollbar', { name: 'Page scroll', exact: true });
  await expect(bar).toHaveCSS('transition-duration', '0s');
  await page.mouse.move(1438, 100);
  await expect(bar).toHaveCSS('opacity', '1');
  await page.clock.install();
  await page.clock.fastForward(2000);
  await expect(bar).toHaveCSS('opacity', '1');
  await page.mouse.move(300, 300);
  await page.clock.fastForward(1000);
  await expect(bar).toHaveCSS('opacity', '0');
});
