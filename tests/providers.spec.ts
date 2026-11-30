import { expect, test, type Page } from '@playwright/test';
import { curated } from '../src/catalog';
import { providerIds, type PlaybackRequest, type ProviderId } from '../shared/api';

async function fixture(page: Page) {
  const requests: PlaybackRequest[] = [];
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/providers')) return route.fulfill({ json: { providers: [
      { id: 'anikoto', name: 'KotoPlay / AniKoto', configured: true, status: 'configured' },
      { id: 'miruro', name: 'Miruro', configured: true, status: 'configured' },
      { id: 'reanime', name: 'Re:Anime', configured: false, status: 'unconfigured', note: 'Origin required.' },
    ] } });
    if (path.endsWith('/availability')) return route.fulfill({ json: { animeId: 154587, providers: (['anikoto', 'miruro'] as ProviderId[]).map(provider => ({ provider, status: 'available', episodes: [
      { id: `${provider}-1`, number: 1, kind: 'regular', audio: ['sub', 'dub'] },
      { id: `${provider}-3`, number: 3, kind: 'regular', audio: ['sub'] },
    ] })) } });
    if (path.endsWith('/servers')) return route.fulfill({ json: { provider: 'anikoto', episodeId: '1', servers: [{ id: 'main', name: 'Main', audio: 'sub' }] } });
    if (path.endsWith('/playback')) {
      const request = route.request().postDataJSON() as PlaybackRequest;
      requests.push(request);
      const provider = request.provider === 'miruro' ? 'miruro' : 'anikoto';
      return route.fulfill({ json: { provider, server: { id: 'main', name: 'Main', audio: request.audio }, episode: request.episode, audio: request.audio, sources: [{ url: `/media/${provider}-${request.audio}`, type: 'webm' }], subtitles: [], attempts: [] } });
    }
    if (/\/anime\/154587$/.test(path)) return route.fulfill({ json: { anime: curated[0] } });
    return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Metadata offline' } } });
  });
  await page.route('**/media/**', route => route.fulfill({ status: 200, contentType: 'video/webm', body: Buffer.from([]) }));
  return requests;
}

test('automatic playback advances in priority order after media failure and stops when exhausted', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => localStorage.setItem('moewatch-settings-v1', JSON.stringify({ audio: 'dub', providerOrder: ['anikoto', 'miruro', 'reanime', 'anipm', 'gotaku', 'mkissa'] })));
  const requests: PlaybackRequest[] = [];
  await page.route('**/api/v1/playback', route => {
    const request = route.request().postDataJSON() as PlaybackRequest;
    requests.push(request);
    if (request.provider !== 'auto' && request.provider !== 'miruro') return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'No matching audio' } } });
    const provider = request.provider === 'auto' ? 'anikoto' : 'miruro';
    return route.fulfill({ json: { provider, server: { id: 'main', name: 'Main', audio: 'dub' }, episode: 1, audio: 'dub', sources: [{ url: `/media/${provider}-broken`, type: 'webm' }], subtitles: [], attempts: [] } });
  });
  await page.goto('/watch/154587/1');
  await expect.poll(() => requests.map(request => request.provider)).toEqual(['auto', 'miruro', 'reanime', 'anipm', 'gotaku', 'mkissa']);
  expect(requests.every(request => request.audio === 'dub' && request.episode === 1)).toBe(true);
  await expect(page.getByRole('alert')).toContainText('No playable source found');
  await page.getByRole('button', { name: 'Playback settings', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Provider', exact: true })).toHaveValue('auto');
});

for (const settings of [{ provider: 'miruro' }, { provider: 'auto', providerFallback: false }]) {
  test(`media failure does not switch providers with ${JSON.stringify(settings)}`, async ({ page }) => {
    const requests = await fixture(page);
    await page.addInitScript(settings => localStorage.setItem('moewatch-settings-v1', JSON.stringify(settings)), settings);
    await page.goto('/watch/154587/1');
    await expect(page.getByRole('alert')).toContainText('cannot be played');
    expect(requests).toHaveLength(1);
    expect(requests[0].provider).toBe(settings.provider);
  });
}

test('provider status reports configuration and limitations truthfully', async ({ page }) => {
  await fixture(page);
  await page.goto('/settings/playback');
  await page.getByRole('combobox', { name: 'Preferred audio' }).selectOption('dub');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Preferred audio' })).toHaveValue('dub');
  await expect(page.getByText('Origin required.')).toBeVisible();
  await expect(page.getByText('Configured', { exact: true })).toHaveCount(2);
  const unavailable = page.locator('.setting-row').filter({ hasText: 'Re:Anime' });
  await expect(unavailable).toContainText('Unavailable');
  await expect(unavailable).toContainText('Origin required.');
  await expect(page.locator('.settings-provider-name')).toHaveCount(providerIds.length);
});

test('provider statuses stay unknown when configuration cannot be loaded', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/v1/providers', route => route.abort());
  await page.goto('/settings/playback');
  await expect(page.getByText('Unknown', { exact: true })).toHaveCount(providerIds.length);
});

test('series uses available episode numbers, not metadata episode count', async ({ page }) => {
  await fixture(page);
  await page.goto('/anime/154587');
  await expect(page.locator('.episode-row')).toHaveCount(2);
  await expect(page.locator('.episode-toolbar')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Episode range' })).toHaveCount(0);
  await expect(page.locator('.episode-row').nth(1)).toHaveAttribute('href', '/watch/154587/3');
  await page.getByRole('link', { name: 'Watch episode 1' }).click();
  await page.getByRole('button', { name: 'Next episode' }).click();
  await expect(page).toHaveURL(/watch\/154587\/3$/);
});

test('watch changes provider and audio through normalized API requests', async ({ page }) => {
  const requests = await fixture(page);
  await page.goto('/watch/154587/1');
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Playback settings', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Provider', exact: true }).locator('option[value="reanime"]')).toBeDisabled();
  await expect(page.getByRole('combobox', { name: 'Provider', exact: true }).locator('option[value="reanime"]')).toContainText('Unavailable');
  expect(requests[0]).toMatchObject({ animeId: 154587, episode: 1, provider: 'auto', audio: 'sub', fallback: true });
  await page.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('miruro');
  await expect.poll(() => requests.at(-1)?.provider).toBe('miruro');
  await page.getByRole('button', { name: 'Subtitles', exact: true }).click();
  await page.getByRole('button', { name: 'Dub', exact: true }).click();
  await expect.poll(() => requests.at(-1)?.audio).toBe('dub');
  await expect(page.locator('video')).toHaveAttribute('src', '/media/miruro-dub');
  expect(requests.at(-1)?.provider).toBe('miruro');
  await expect(page.getByLabel('Choose a local video')).toBeAttached();
});

test('watch disables providers without the selected episode and audio', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => localStorage.setItem('moewatch-settings-v1', JSON.stringify({ audio: 'dub' })));
  await page.goto('/watch/154587/3');
  await page.getByRole('button', { name: 'Playback settings', exact: true }).click();
  const provider = page.getByRole('combobox', { name: 'Provider', exact: true });
  await expect(provider.locator('option[value="anikoto"]')).toBeDisabled();
  await expect(provider.locator('option[value="miruro"]')).toBeDisabled();
  await expect(provider.locator('option[value="auto"]')).toBeEnabled();
});

test('provider failures keep local playback accessible', async ({ page }) => {
  await fixture(page);
  await page.route('**/availability', route => route.fulfill({ json: { animeId: 154587, providers: [{ provider: 'anikoto', status: 'error', episodes: [], error: { code: 'UPSTREAM_BLOCKED', message: 'Provider blocked request' } }] } }));
  await page.goto('/watch/154587/1');
  await expect(page.getByText('no source could be found...', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Choose a local video')).toBeAttached();
  await page.getByRole('button', { name: 'Playback settings', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Provider', exact: true }).locator('option[value="anikoto"]')).toBeDisabled();
  await page.setViewportSize({ width: 375, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
