import { test, expect } from '@playwright/test';

test('desktop external anchors invoke the system browser, including nested icons', async ({ page }) => {
  await page.route('**/external-link-test', route => route.fulfill({ contentType: 'text/html', body: '<main></main>' }));
  await page.goto('/external-link-test');
  await page.evaluate(() => {
    Object.assign(window, { __TAURI_INTERNALS__: {
      invoke: async (command: string, args: { url: string }) => {
        document.querySelector('main')?.setAttribute('data-opened', `${command} ${args.url}`);
      },
    }, isTauri: true });
    document.querySelector('main')!.innerHTML = '<a href="https://anilist.co/user/example" target="_blank"><span>AniList</span></a><a href="https://github.com/mqt464/Moewatch/issues/new" target="_blank">GitHub</a><a href="/settings">Internal</a>';
  });
  await page.addScriptTag({ type: 'module', content: "import { connectExternalLinks } from '/src/externalLinks.ts'; connectExternalLinks(); document.querySelector('main').dataset.ready = 'true';" });
  await expect(page.locator('main')).toHaveAttribute('data-ready', 'true');
  await page.getByText('AniList', { exact: true }).click();
  await expect(page.locator('main')).toHaveAttribute('data-opened', 'plugin:opener|open_url https://anilist.co/user/example');
  await page.getByText('GitHub', { exact: true }).click();
  await expect(page.locator('main')).toHaveAttribute('data-opened', 'plugin:opener|open_url https://github.com/mqt464/Moewatch/issues/new');
  await page.getByText('Internal', { exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
});
