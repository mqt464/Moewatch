import { selectChoice } from './select-choice';
import { test, expect } from '@playwright/test';
import { curated } from '../src/catalog';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0; localStorage.removeItem('moewatch.hero-history'); });
});

test('homepage Watching includes rewatching and excludes inactive list statuses', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.addInitScript(titles => {
    localStorage.setItem('moewatch-library-v1', JSON.stringify({ saved: titles, progress: [],
      statuses: Object.fromEntries(titles.map((anime, index) => [anime.id, ['CURRENT', 'REPEATING', 'PLANNING'][index]])),
    }));
  }, curated.slice(0, 3));
  await page.goto('/');
  const row = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Watching', exact: true }) });
  await expect(row.locator('article')).toHaveCount(2);
});

test('My List keeps episode progress inside posters in every category', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.addInitScript(({ titles }) => {
    const states = ['CURRENT', 'PAUSED', 'PLANNING', 'COMPLETED', 'DROPPED'];
    localStorage.setItem('moewatch-library-v1', JSON.stringify({ saved: titles,
      statuses: Object.fromEntries(titles.map((anime, index) => [anime.id, states[index]])),
      progress: titles.map(anime => ({ anime, episode: 4, time: 300, duration: 1200, updated: Date.now() })),
    }));
  }, { titles: curated.slice(0, 5) });
  await page.goto('/list');
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('progressbar')).toHaveCount(5);
    for (const poster of await page.locator('.saved-poster').all()) {
      await expect(poster.getByText('Episode 4', { exact: true })).toBeVisible();
      await expect(poster.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
      const image = await poster.locator('.poster-image').boundingBox();
      for (const element of [poster.locator('.poster-episode'), poster.getByRole('progressbar')]) {
        const bounds = await element.boundingBox();
        expect(bounds!.x).toBeGreaterThanOrEqual(image!.x);
        expect(bounds!.y).toBeGreaterThanOrEqual(image!.y);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(image!.x + image!.width + 1);
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(image!.y + image!.height + 1);
      }
    }
  }
});

test('My List groups statuses in order and hides empty groups', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.addInitScript(({ titles }) => {
    localStorage.setItem('moewatch-library-v1', JSON.stringify({ saved: titles, progress: [], statuses: {
      [titles[0].id]: 'DROPPED', [titles[1].id]: 'COMPLETED', [titles[2].id]: 'PLANNING',
      [titles[3].id]: 'PAUSED', [titles[4].id]: 'CURRENT', [titles[5].id]: 'REPEATING',
    } }));
  }, { titles: curated.slice(0, 6) });
  await page.goto('/list');
  await expect(page.locator('.library-group > h2')).toHaveText(['Watching', 'Paused', 'Planning', 'Completed', 'Dropped']);
  await expect(page.getByRole('region', { name: 'Watching', exact: true }).locator('.poster')).toHaveCount(2);
  await selectChoice(page.getByRole('combobox', { name: `List status for ${curated[3].title}` }), 'PLANNING');
  await expect(page.locator('.library-group > h2')).toHaveText(['Watching', 'Planning', 'Completed', 'Dropped']);
  await expect(page.getByRole('region', { name: 'Planning', exact: true }).locator('.poster')).toHaveCount(2);
});

test('Discover Watching uses portrait posters when selected and only Watching entries', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.addInitScript(({ titles }) => {
    localStorage.setItem('moewatch-library-v1', JSON.stringify({
      saved: titles, progress: [{ anime: titles[0], episode: 3, time: 300, duration: 1200, updated: Date.now() }],
      statuses: { [titles[0].id]: 'CURRENT', [titles[1].id]: 'DROPPED', [titles[2].id]: 'PLANNING', [titles[3].id]: 'COMPLETED' },
    }));
  }, { titles: curated.slice(0, 4) });
  await page.goto('/');
  await page.evaluate(() => { const value = JSON.parse(localStorage.getItem('moewatch-settings-v1') || '{}'); localStorage.setItem('moewatch-settings-v1', JSON.stringify({ ...value, homeLayout: { ...value.homeLayout, continueStyle: 'portrait' } })); });
  await page.reload();
  const row = page.getByRole('region', { name: 'Watching', exact: true });
  await expect(row.locator('.poster')).toHaveCount(1);
  await expect(row.locator('.poster h3')).toHaveText(curated[0].title);
  await expect(row.locator('.continue-card, .landscape-rail')).toHaveCount(0);
  await expect(row.locator('.poster-link')).toHaveAttribute('href', `/anime/${curated[0].id}`);
  await expect(row.getByText('Episode 3', { exact: true })).toBeVisible();
  await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
});

test('expired session offers sign-in without claiming OAuth is unconfigured', async ({ page }) => {
  await page.route('**/api/v1/account', route => route.fulfill({ json: { configured: true, user: null, error: 'Session expired' } }));
  await page.goto('/settings/account');
  await expect(page.getByText('Session expired', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with AniList' })).toBeEnabled();
  await expect(page.getByText('AniList sign-in is not configured on this server.')).toHaveCount(0);
});

test('list status persists, marks the active menu option and supports removal', async ({ page }) => {
  await page.route('**/api/v1/**', route => route.abort());
  await page.goto('/anime/154587');
  const status = page.getByRole('combobox', { name: /List status for Frieren/ });
  await expect(status).toBeEnabled();
  await status.click();
  await expect(status).toHaveAttribute('aria-expanded', 'true');
  await status.click();
  await expect(status).toHaveAttribute('aria-expanded', 'false');
  await selectChoice(status, 'CURRENT');
  await expect(status).toHaveAttribute('value', 'CURRENT');
  await status.click();
  await expect(page.getByRole('option', { name: 'Watching', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await selectChoice(status, 'DROPPED');
  await page.reload();
  await expect(status).toHaveAttribute('value', 'DROPPED');
  await selectChoice(status, 'COMPLETED');
  await expect(status).toHaveAttribute('value', 'COMPLETED');
  await page.screenshot({ path: 'test-results/list-status-desktop.png' });
  await page.setViewportSize({ width: 375, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/list-status-mobile.png' });
  await page.goto('/list');
  const saved = page.getByRole('combobox', { name: /List status for Frieren/ });
  await expect(saved).toHaveAttribute('value', 'COMPLETED');
  await selectChoice(saved, '');
  await expect(page.locator('.saved-grid .poster')).toHaveCount(0);
});

test('connected status selection updates AniList through the sync API', async ({ page }) => {
  const anime = curated.find(a => a.id === 154587)!;
  let entry = { id: 1, mediaId: anime.id, anime, progress: 2, status: 'CURRENT', updatedAt: 1 };
  let written: Record<string, unknown> | undefined;
  let reads = 0;
  await page.route('**/api/v1/**', route => route.abort());
  await page.route('**/api/v1/account', route => route.fulfill({ json: { configured: true, user: { id: 42, name: 'Test', avatar: '' } } }));
  await page.route('**/api/v1/account/list', route => {
    if (route.request().method() === 'PUT') {
      written = route.request().postDataJSON();
      entry = { ...entry, status: String(written!.status), progress: Number(written!.progress) };
      return route.fulfill({ json: { entry } });
    }
    reads++;
    return route.fulfill({ json: { entries: [entry] } });
  });
  await page.goto('/anime/154587');
  const status = page.getByRole('combobox', { name: /List status for Frieren/ });
  await expect(status).toHaveAttribute('value', 'CURRENT');
  await selectChoice(status, 'COMPLETED');
  await expect.poll(() => written?.status).toBe('COMPLETED');
  expect(written?.progress).toBe(anime.episodes);
  await expect(status).toHaveAttribute('value', 'COMPLETED');
  await expect.poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('moewatch-anilist-42-v1') || '{}').pending || {}).length)).toBe(0);
  expect(reads).toBe(2, 'initial import and pre-edit conflict check, without a post-write full read');
});

test('a later failed write retains earlier acknowledgements and the unsent edit', async ({ page }) => {
  const entries = curated.slice(0, 2).map((anime, index) => ({ id: index + 1, mediaId: anime.id, anime, progress: 2, status: 'CURRENT', updatedAt: 1 })).sort((a, b) => a.mediaId - b.mediaId);
  await page.route('**/api/v1/**', route => route.abort());
  await page.route('**/api/v1/account', route => route.fulfill({ json: { configured: true, user: { id: 42, name: 'Test', avatar: '' } } }));
  await page.addInitScript(entries => {
    localStorage.setItem('moewatch-anilist-42-v1', JSON.stringify({
      entries, library: { saved: entries.map(entry => entry.anime), progress: [] }, lastSynced: null,
      pending: Object.fromEntries(entries.map(entry => [entry.mediaId, { mediaId: entry.mediaId, status: 'CURRENT', progress: 3, edited: Date.now() }])),
    }));
  }, entries);
  await page.route('**/api/v1/account/list', route => {
    if (route.request().method() === 'PUT') {
      const input = route.request().postDataJSON();
      if (input.mediaId === entries[1].mediaId) return route.fulfill({ status: 502, json: { error: { message: 'Simulated save failure' } } });
      entries[0] = { ...entries[0], progress: 3 };
      return route.fulfill({ json: { entry: entries[0] } });
    }
    return route.fulfill({ json: { entries } });
  });
  await page.goto('/settings/account');
  await expect(page.getByText('Simulated save failure', { exact: true })).toBeVisible();
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('moewatch-anilist-42-v1') || '{}'));
  expect(state.pending[entries[0].mediaId]).toBeUndefined();
  expect(state.pending[entries[1].mediaId].progress).toBe(3);
  expect(state.entries.find((entry: { mediaId: number }) => entry.mediaId === entries[0].mediaId).progress).toBe(3);
});

test('clearing connected history stays cleared after sync and reload', async ({ page }) => {
  const anime = curated[0];
  const entry = { id: 1, mediaId: anime.id, anime, progress: 2, status: 'CURRENT', updatedAt: 1 };
  const writes: string[] = [];
  await page.route('**/api/v1/**', route => route.abort());
  await page.route('**/api/v1/account', route => route.fulfill({ json: { configured: true, user: { id: 42, name: 'Test', avatar: '' } } }));
  await page.route('**/api/v1/account/list', route => {
    if (route.request().method() !== 'GET') writes.push(route.request().method());
    return route.fulfill({ json: { entries: [entry] } });
  });
  await page.goto('/settings/data');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('moewatch-anilist-42-v1') || '{}').library?.progress?.length)).toBe(1);
  page.on('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByRole('button', { name: 'Clear history', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'Sync now', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Synced', exact: true })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sync now', exact: true })).toBeEnabled();
  const library = await page.evaluate(() => JSON.parse(localStorage.getItem('moewatch-anilist-42-v1') || '{}').library);
  expect(library.progress).toEqual([]);
  expect(library.saved).toHaveLength(1);
  expect(writes).toEqual([]);
});
