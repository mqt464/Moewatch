import { test, expect } from '@playwright/test';

test.use({ video: 'on' });

test('browser context menus are disabled outside explicitly configured elements', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.goto('/');
  for (const selector of ['main', '.brand', '.brand img']) {
    expect(await page.locator(selector).first().evaluate(element => {
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    })).toBe(true);
  }
  await page.locator('.brand').click({ button: 'right' });
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.locator('.poster-link').first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Set status' })).toBeVisible();
});

test('anime context menu updates the existing list status and restores focus', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.goto('/');
  const poster = page.locator('.poster-link').first();
  await poster.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Set status' }).focus();
  await page.keyboard.press('ArrowRight');
  const watching = page.getByRole('menuitemradio', { name: 'Watching', exact: true });
  await expect(watching).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await poster.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Set status' }).hover();
  await expect(watching).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('menuitem', { name: 'Remove from list', exact: true })).toBeVisible();
  await watching.focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: 'Set status' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.getByRole('button', { name: 'Profile menu' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menu', { name: 'Profile', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Profile menu' })).toBeFocused();
  await poster.focus();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'Set status' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Open AniList page' })).toHaveAttribute('href', /https:\/\/anilist.co\/anime\/\d+/);
});

test('submenu fits narrow screens, large text, long labels and sparse data', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 480 });
  for (const mode of ['demo', 'worst', 'empty', 'one']) {
    await page.goto(`/tests/fixtures/action-menu.html?data=${mode}`);
    await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
    await page.getByRole('button', { name: 'Open menu', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Set status' }).click();
    const submenu = page.getByRole('menu', { name: 'Set status', exact: true });
    await expect(submenu).toBeVisible();
    const bounds = await submenu.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(480);
    expect(await submenu.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await submenu.evaluate(element => {
      let zoom = 1;
      for (let node: Element | null = element; node; node = node.parentElement) zoom *= Number(getComputedStyle(node).zoom) || 1;
      return zoom;
    })).toBe(1);
    await expect(submenu).toHaveCSS('opacity', '1');
    await page.screenshot({ path: testInfo.outputPath(`${mode}.png`) });
  }
});

test('diagonal pointer travel keeps submenu available and favourites use the existing API', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.route('**/api/v1/account', route => route.fulfill({ json: { configured: true, user: { id: 42, name: 'Test', avatar: '' } } }));
  await page.route('**/api/v1/account/list', route => route.fulfill({ json: { entries: [] } }));
  let favourite = false;
  await page.route('**/api/v1/account/favourites/*', route => {
    if (route.request().method() === 'PUT') favourite = route.request().postDataJSON().isFavourite;
    return route.fulfill({ json: { isFavourite: favourite, isFavouriteBlocked: false } });
  });
  await page.goto('/');
  await page.locator('.poster-link').first().click({ button: 'right' });
  const add = page.getByRole('menuitem', { name: 'Add to favourites', exact: true });
  await expect(add).toBeEnabled();
  await add.click();
  await expect(page.getByRole('menuitem', { name: 'Remove from favourites', exact: true })).toBeVisible();
  expect(favourite).toBe(true);
  await page.getByRole('menuitem', { name: 'Set status' }).hover();
  const completed = page.getByRole('menuitemradio', { name: 'Completed', exact: true });
  await expect(completed).toBeVisible();
  const bounds = await completed.boundingBox();
  await page.mouse.move(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2, { steps: 12 });
  await expect(completed).toBeVisible();
  await completed.click();
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('keyboard and reduced motion menus have no transform animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/tests/fixtures/action-menu.html');
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('ArrowDown');
  const menu = page.getByRole('menu', { name: 'Fixture', exact: true });
  await expect(menu).toBeVisible();
  expect(await menu.evaluate(element => getComputedStyle(element).transitionDuration)).toBe('0s');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open menu' }).click();
  expect(await menu.evaluate(element => getComputedStyle(element).transform)).toBe('none');
});
