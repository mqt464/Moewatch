import { test, expect } from '@playwright/test';

for (const desktopFlag of [true, false]) {
test(`desktop external anchors invoke the system browser (desktop flag: ${desktopFlag})`, async ({ page }) => {
  await page.route('**/external-link-test', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
  await page.goto('/external-link-test');
  await page.evaluate(desktopFlag => {
    Object.assign(window, { __TAURI_INTERNALS__: {
      invoke: async (command: string, args: { url: string }) => {
        document.querySelector('main')?.setAttribute('data-opened', `${command} ${args.url}`);
      },
    }, isTauri: desktopFlag });
    document.querySelector('main')!.innerHTML = '<a href="https://anilist.co/user/example" target="_blank"><span>AniList</span></a><a href="https://github.com/mqt464/Moewatch/issues/new" target="_blank">GitHub</a><a href="/settings">Internal</a>';
    // Menu items may stop bubbling when selecting an item closes the popup.
    document.querySelector('main')!.addEventListener('click', event => event.stopPropagation());
  }, desktopFlag);
  await page.addScriptTag({ type: 'module', content: "import { connectExternalLinks } from '/src/externalLinks.ts'; connectExternalLinks(); document.querySelector('main').dataset.ready = 'true';" });
  await expect(page.locator('main')).toHaveAttribute('data-ready', 'true');
  await page.getByText('AniList', { exact: true }).click();
  await expect(page.locator('main')).toHaveAttribute('data-opened', 'plugin:opener|open_url https://anilist.co/user/example');
  await page.getByText('GitHub', { exact: true }).click();
  await expect(page.locator('main')).toHaveAttribute('data-opened', 'plugin:opener|open_url https://github.com/mqt464/Moewatch/issues/new');
  await page.getByText('Internal', { exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
});
}

test('web links retain native browser navigation', async ({ page }) => {
  await page.route('**/external-link-test', route => route.fulfill({ contentType: 'text/html', body: '<a href="https://example.com/" target="_blank">External</a>' }));
  await page.route('https://example.com/', route => route.fulfill({ body: 'External page' }));
  await page.goto('/external-link-test');
  await page.addScriptTag({ type: 'module', content: "import { connectExternalLinks } from '/src/externalLinks.ts'; connectExternalLinks(); document.body.dataset.ready = 'true';" });
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  const popupPromise = page.waitForEvent('popup');
  await page.getByText('External', { exact: true }).click();
  const popup = await popupPromise;
  await expect(popup).toHaveURL('https://example.com/');
  await popup.close();
});
