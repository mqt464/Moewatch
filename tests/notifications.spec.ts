import { test, expect } from '@playwright/test';
import curated from '../src/curated.json' with { type: 'json' };
import type { MouseEvent as ReactMouseEvent } from 'react';
import { selectChoice } from './select-choice';

const downloads = { downloads: [], location: 'C:\\Downloads', canPickFolder: false, storage: { video: 0, artwork: 0, subtitles: 0, total: 0, capacity: 0, free: 0 }, settings: { simultaneous: 1, limitGiB: 0 } };

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.route('**/api/v1/account', route => route.fulfill({ json: { configured: true, user: { id: 42, name: 'Test', avatar: '' } } }));
  await page.route('**/api/v1/account/list', route => route.fulfill({ json: { entries: [] } }));
  await page.route('**/api/v1/anime/154587', route => route.fulfill({ json: { anime: curated[0] } }));
});

test('rate-limited favourites roll back, deduplicate and allow keyboard dismissal', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/v1/account/favourites/*', route => route.request().method() === 'GET'
    ? route.fulfill({ json: { isFavourite: false, isFavouriteBlocked: false } })
    : route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'AniList rate limit reached; try again later' } } }));
  await page.goto('/anime/154587');
  const heart = page.getByRole('button', { name: 'Favourite on AniList', exact: true });
  await heart.click();
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toContainText('AniList rate limit reached');
  await expect(toast).toContainText('Try again in a minute.');
  await expect(toast.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await heart.click();
  await expect(toast).toHaveCount(1);
  await expect(heart).toBeEnabled();
  await expect(page.locator('.favourite-error')).toHaveCount(0);
  await expect(toast).toHaveCSS('background-color', 'rgb(25, 20, 25)');
  await expect(toast.locator('[data-title]')).toHaveCSS('font-weight', '400');
  await expect(toast).toHaveCSS('transition-property', 'opacity');
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await toast.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  }
  await expect(toast).toHaveCSS('border-width', '0px');
  await expect(toast.locator('[data-icon]')).toBeHidden();
  await expect(toast.locator('[data-close-button]')).toHaveCount(0);
  await toast.getByRole('button', { name: /Dismiss notification/ }).focus();
  await page.keyboard.press('Enter');
  await expect(toast).toHaveCount(0);
});

test('first-load favourites failure keeps its explanation by the disabled button', async ({ page }) => {
  await page.route('**/api/v1/account/favourites/*', route => route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'Rate limited' } } }));
  await page.goto('/anime/154587');
  await expect(page.locator('.favourite-error')).toContainText('Could not load AniList favourites');
  await expect(page.getByRole('button', { name: 'Favourite on AniList', exact: true })).toBeDisabled();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('toast actions run separately from dismissal and can keep the toast open', async ({ page }) => {
  await page.goto('/settings/account');
  await page.evaluate(async () => {
    const path = '/src/notifications.tsx';
    const { notifyError } = await import(path);
    document.body.dataset.keepToastOpen = 'true';
    notifyError(new Error('Could not save.'), 'Save failed.', {
      label: 'Retry', onClick: (event: ReactMouseEvent<HTMLButtonElement>) => {
        document.body.dataset.actionCount = String(Number(document.body.dataset.actionCount || 0) + 1);
        if (document.body.dataset.keepToastOpen === 'true') event.preventDefault();
      },
    });
  });
  const toast = page.locator('[data-sonner-toast]');
  await toast.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-action-count', '1');
  await expect(toast).toBeVisible();
  await page.evaluate(() => { delete document.body.dataset.keepToastOpen; });
  await toast.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-action-count', '2');
  await expect(toast).toHaveCount(0);
});

test('toast motion uses app tokens and long stacked messages fit a touch screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 320, height: 844 });
  let attempts = 0;
  await page.route('**/api/v1/account/favourites/*', route => route.request().method() === 'GET'
    ? route.fulfill({ json: { isFavourite: false, isFavouriteBlocked: false } })
    : route.fulfill({ status: 502, json: { error: { message: `Attempt ${++attempts}: AniList could not save your favourite. Your previous favourite state has been restored. Please try again later.` } } }));
  await page.goto('/anime/154587');
  const heart = page.getByRole('button', { name: 'Favourite on AniList', exact: true });
  for (let i = 0; i < 3; i++) {
    await heart.click();
    await expect(heart).toBeEnabled();
  }
  const toasts = page.locator('[data-sonner-toast]');
  await page.evaluate(async () => {
    const path = '/src/notifications.tsx';
    const { notify } = await import(path);
    notify('Another action failed.');
    notify('A third action failed.');
  });
  await expect(toasts).toHaveCount(3);
  const front = page.locator('[data-sonner-toast][data-front="true"]');
  await expect(front).toHaveCSS('transition-duration', '0.22s, 0.16s');
  await expect(front).toHaveCSS('transition-timing-function', 'cubic-bezier(0.23, 1, 0.32, 1), cubic-bezier(0.23, 1, 0.32, 1)');
  await front.hover();
  await expect(front).toHaveAttribute('data-expanded', 'true');
  const box = await front.boundingBox();
  const title = await front.locator('[data-title]').boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(title!.x + title!.width).toBeLessThanOrEqual(box!.x + box!.width);
  await front.getByRole('button', { name: /Dismiss notification/ }).click();
  await expect(toasts).toHaveCount(2);
});

test('automatic sync stays quiet and manual sync toasts while preserving retry status', async ({ page }) => {
  await page.route('**/api/v1/account/list', route => route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'AniList rate limit reached' } } }));
  await page.goto('/settings/account');
  await expect(page.locator('.settings-row-feedback-error')).toContainText('AniList rate limit reached');
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'AniList rate limit reached.' })).toContainText('Try again in a minute.');
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeEnabled();
});

test('blocked sign-in uses a toast instead of an inline account error', async ({ page }) => {
  await page.route('**/api/v1/account', route => route.fulfill({ json: { configured: true, user: null } }));
  await page.addInitScript(() => { window.open = () => null; });
  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Sign in with AniList', exact: true }).click();
  await expect(page.locator('[data-sonner-toast]')).toContainText('Allow popups to sign in with AniList.');
  await expect(page.locator('.settings-notice-error')).toHaveCount(0);
});

test('download request failure uses a toast and leaves the action available', async ({ page }) => {
  await page.route('**/api/v1/downloads', route => route.request().method() === 'GET'
    ? route.fulfill({ json: downloads })
    : route.fulfill({ status: 502, json: { error: { message: 'Download could not be updated.' } } }));
  await page.goto('/anime/154587');
  const download = page.getByRole('button', { name: /Download all available episodes/ });
  await download.click();
  await expect(page.locator('[data-sonner-toast]')).toContainText('Download could not be updated.');
  await expect(download).toBeEnabled();
  await expect(page.locator('.download-inline-error')).toHaveCount(0);
});

test('clipboard failure keeps retry available without inline error text', async ({ page }) => {
  await page.route('**/api/v1/downloads', route => route.fulfill({ json: downloads }));
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('Clipboard blocked'); } } }));
  await page.goto('/settings/downloads');
  const copy = page.getByRole('button', { name: 'Copy download location', exact: true });
  await copy.click();
  await expect(page.locator('[data-sonner-toast]')).toContainText('Could not copy. Try again.');
  await expect(copy).toHaveAttribute('title', 'Retry copy');
  await expect(copy).toBeEnabled();
  await expect(page.locator('.settings-copy-error')).toHaveCount(0);
});

test('discussion like failure leaves the count unchanged and reports a toast', async ({ page }) => {
  await page.route('**/api/v1/discussions/154587?*', route => route.fulfill({ json: { Page: { pageInfo: { hasNextPage: false }, threads: [{ id: 1, title: 'Discussion', body: 'Example', replyCount: 0, createdAt: 1, user: null, likeCount: 12, isLiked: false, isLocked: false }] } } }));
  await page.route('**/api/v1/discussions/like', route => route.fulfill({ status: 429, json: { error: { code: 'RATE_LIMITED', message: 'AniList rate limit reached' } } }));
  await page.goto('/anime/154587');
  await page.getByRole('tab', { name: 'Discussions', exact: true }).click();
  const like = page.getByRole('button', { name: 'Like', exact: true });
  await like.click();
  await expect(page.locator('[data-sonner-toast]')).toContainText('AniList rate limit reached');
  await expect(like).toContainText('12');
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await expect(like).toBeEnabled();
  await expect(page.locator('.discussion-like-error')).toHaveCount(0);
});

test('favourite Retry stays available across failures and clears after success', async ({ page }) => {
  await page.clock.install();
  let attempts = 0;
  await page.route('**/api/v1/account/favourites/*', route => route.request().method() === 'GET'
    ? route.fulfill({ json: { isFavourite: false, isFavouriteBlocked: false } })
    : ++attempts < 3 ? route.fulfill({ status: 502, json: { error: { message: 'Could not sync favourite with AniList' } } })
      : route.fulfill({ json: { isFavourite: true, isFavouriteBlocked: false } }));
  await page.goto('/anime/154587');
  await page.getByRole('button', { name: 'Favourite on AniList', exact: true }).click();
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
  await page.clock.fastForward(8000);
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect.poll(() => attempts).toBe(2);
  await expect(toast).toHaveCount(1);
  await toast.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Remove from AniList favourites', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.clock.fastForward(500);
  await expect(toast).toHaveCount(0);
});

test('manual sync updates one toast and reports success only after the response', async ({ page }) => {
  let reads = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/account/list', async route => {
    if (++reads > 1) await pending;
    return route.fulfill({ json: { entries: [] } });
  });
  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Sync now', exact: true }).click();
  const toast = page.locator('[data-sonner-toast]');
  try {
    await expect(toast).toHaveCount(1);
    await expect(toast).toContainText('Syncing AniList');
    await expect(toast).not.toContainText('AniList synced.');
  } finally { release(); }
  await expect(toast).toHaveCount(1);
  await expect(toast).toContainText('AniList synced.');
});

test('Undo restores a removed list status without replacing watch progress', async ({ page }) => {
  await page.route('**/api/v1/account', route => route.fulfill({ json: { configured: true, user: null } }));
  await page.addInitScript(anime => localStorage.setItem('moewatch-library-v1', JSON.stringify({ saved: [anime], statuses: { [anime.id]: 'PAUSED' }, progress: [{ anime, episode: 2, time: 600, duration: 1440, updated: Date.now() }] })), curated[0]);
  await page.goto('/anime/154587');
  const status = page.getByRole('combobox', { name: /List status for/ });
  await expect(status).toHaveAttribute('value', 'PAUSED');
  await selectChoice(status, '');
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toContainText('removed from your list');
  await toast.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(status).toHaveAttribute('value', 'PAUSED');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('moewatch-library-v1')!).progress[0].time)).toBe(600);
});

test('download completion notifies once and ignores already complete jobs at startup', async ({ page }) => {
  await page.clock.install();
  let finished = false;
  await page.route('**/api/v1/downloads', route => route.fulfill({ json: { ...downloads, downloads: [{ id: 'job', anime: curated[0], audio: 'sub', quality: 720, provider: 'auto', created: 1, episodes: [{ number: 1, status: finished ? 'complete' : 'downloading', progress: finished ? 1 : .5, bytes: 10 }] }] } }));
  await page.goto('/settings/downloads');
  await expect(page.getByRole('button', { name: 'Copy download location', exact: true })).toBeEnabled();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
  finished = true;
  await page.clock.fastForward(2100);
  const toast = page.locator('[data-sonner-toast]');
  await expect(toast).toContainText('ready to watch offline');
  await expect(toast.getByRole('button', { name: 'View downloads', exact: true })).toBeVisible();
  await page.clock.fastForward(2100);
  await expect(toast).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Copy download location', exact: true })).toBeEnabled();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('Retry of a failed start never cancels a download discovered by polling', async ({ page }) => {
  await page.clock.install();
  let posts = 0;
  let deletes = 0;
  await page.route('**/api/v1/downloads**', route => {
    if (route.request().method() === 'DELETE') { deletes++; return route.fulfill({ json: {} }); }
    if (route.request().method() === 'POST') {
      posts++;
      return posts === 1 ? route.fulfill({ status: 502, json: { error: { message: 'Download response unavailable.' } } }) : route.fulfill({ json: {} });
    }
    return route.fulfill({ json: { ...downloads, downloads: posts ? [{ id: 'accepted-job', anime: curated[0], audio: 'sub', quality: 720, provider: 'auto', created: 1, episodes: [{ number: 1, status: 'downloading', progress: .5, bytes: 10 }] }] : [] } });
  });
  await page.goto('/anime/154587');
  await page.getByRole('button', { name: /Download all available episodes/ }).click();
  await page.clock.fastForward(2100);
  await expect(page.getByRole('button', { name: /Cancel download of/ })).toBeVisible();
  await page.locator('[data-sonner-toast]').getByRole('button', { name: 'Retry', exact: true }).click();
  await expect.poll(() => posts).toBe(2);
  expect(deletes).toBe(0);
});
