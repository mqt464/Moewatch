import { selectChoice } from './select-choice';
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
    if (path === '/api/v1/playback') {
      const request = route.request().postDataJSON() as PlaybackRequest;
      requests.push(request);
      if (request.excluded?.length) return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Exhausted' } } });
      const provider = request.provider === 'miruro' ? 'miruro' : 'anikoto';
      return route.fulfill({ json: { provider, server: { id: 'main', name: 'Main', audio: request.audio }, episode: request.episode, audio: request.audio, sources: [{ url: `/media/${provider}-${request.audio}`, type: 'webm' }], subtitles: [], attempts: [] } });
    }
    if (/\/anime\/154587$/.test(path)) return route.fulfill({ json: { anime: curated[0] } });
    return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Metadata offline' } } });
  });
  await page.route('**/media/**', route => route.fulfill({ status: 200, contentType: 'video/webm', body: Buffer.from([]) }));
  return requests;
}


async function choices(page: Page, label: string) {
  await page.getByRole('button', { name: 'Playback settings', exact: true }).click();
  await page.getByRole('button', { name: new RegExp('^' + label + ' ') }).click();
  return page.getByRole('group', { name: label, exact: true });
}

for (const provider of ['anizone', 'kickassanime'] as const) test(`${provider} appears in settings and retains manual dub playback after reload`, async ({ page }) => {
  const requests = await fixture(page);
  await page.route('**/api/v1/providers', route => route.fulfill({ json: { providers: [{ id: provider, name: provider === 'anizone' ? 'AniZone' : 'KickAssAnime', configured: true, status: 'configured' }] } }));
  await page.route('**/api/v1/anime/*/availability*', route => route.fulfill({ json: { animeId: 154587, providers: [{ provider: new URL(route.request().url()).searchParams.get('provider'), status: 'available', episodes: [{ id: '1', number: 1, kind: 'regular', audio: [], audioStatus: 'unknown' }] }] } }));
  await page.route('**/api/v1/playback', route => {
    const input = route.request().postDataJSON(); requests.push(input);
    return route.fulfill({ json: { provider, server: { id: 'main', name: 'Main', audio: input.audio }, episode: 1, audio: input.audio, sources: [{ url: '/media/pending', type: 'hls' }], subtitles: [], attempts: [] } });
  });
  await page.route('**/media/**', route => route.fulfill({ contentType: 'application/vnd.apple.mpegurl', body: '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-ENDLIST' }));
  await page.addInitScript(value => localStorage.setItem('moewatch-settings-v1', JSON.stringify({ provider: value, audio: 'dub' })), provider);
  await page.goto('/settings/playback');
  const row = page.locator(`[data-provider-id="${provider}"]`);
  await expect(row.locator('.provider-health-indicator')).toHaveCount(2);
  await expect(row.locator('img')).toHaveJSProperty('complete', true);
  await page.goto('/watch/154587/1');
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  await page.reload();
  await expect.poll(() => requests.length).toBeGreaterThan(1);
  expect(requests.every(request => request.provider === provider && request.audio === 'dub')).toBe(true);
});

test('automatic playback excludes failed servers and keeps its audio', async ({ page }) => {
  await fixture(page);
  const requests: PlaybackRequest[] = [];
  await page.route('**/api/v1/playback', route => {
    const request: PlaybackRequest = route.request().postDataJSON(); requests.push(request);
    if (request.excluded?.includes('anikoto:backup')) return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Exhausted' } } });
    const server = request.excluded?.length ? 'backup' : 'main';
    return route.fulfill({ json: { provider: 'anikoto', server: { id: server, name: server, audio: request.audio }, episode: 1, audio: request.audio, sources: [{ url: '/media/' + server, type: 'webm' }], subtitles: [], attempts: [] } });
  });
  await page.goto('/watch/154587/1');
  await expect(page.getByRole('alert')).toContainText('No playable source found');
  expect(requests.map(request => request.excluded || [])).toEqual([[], ['anikoto:main'], ['anikoto:main', 'anikoto:backup']]);
  expect(requests.every(request => request.provider === 'auto' && request.audio === 'sub')).toBe(true);
});

test('manual provider recovery stays within that provider', async ({ page }) => {
  const requests = await fixture(page);
  await page.addInitScript(() => localStorage.setItem('moewatch-settings-v1', JSON.stringify({ provider: 'miruro' })));
  await page.goto('/watch/154587/1');
  await expect(page.getByRole('alert')).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests.every(request => request.provider === 'miruro')).toBe(true);
  expect(requests[1].excluded).toEqual(['miruro:main']);
});

test('series uses available regular episode numbers', async ({ page }) => {
  await fixture(page);
  await page.goto('/anime/154587');
  await expect(page.locator('.episodes-grid a')).toHaveCount(2);
});

test('provider menu stays selectable after fallback to available sub audio', async ({ page }) => {
  const requests = await fixture(page);
  await page.addInitScript(() => localStorage.setItem('moewatch-settings-v1', JSON.stringify({ audio: 'dub' })));
  await page.goto('/watch/154587/3');
  const providers = await choices(page, 'Provider');
  await expect(providers.getByRole('button', { name: 'Miruro', exact: true })).toBeEnabled();
  await expect(providers.getByRole('button', { name: /^Re:Anime/ })).toBeEnabled();
  await expect(providers.getByRole('button', { name: 'Automatic', exact: true })).toBeEnabled();
  expect(requests.every(request => request.audio === 'sub')).toBe(true);
});

test('playback waits for audio availability and starts once results settle', async ({ page }) => {
  const requests = await fixture(page);
  await page.route('**/media/**', () => {});
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/anime/*/availability*', async route => {
    await pending;
    await route.fulfill({ json: { animeId: 154587, providers: [{ provider: new URL(route.request().url()).searchParams.get('provider'), status: 'not-found', episodes: [] }] } });
  });
  try {
    await page.goto('/watch/154587/1', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('status', { name: 'Finding video source' })).toBeVisible();
    expect(requests).toHaveLength(0);
    const providers = await choices(page, 'Provider');
    await expect(providers.getByRole('button', { name: 'Miruro (Checking...)', exact: true })).toBeEnabled();
    release();
    await expect.poll(() => requests.length).toBe(1);
    await expect(page.locator('video')).toBeAttached();
  } finally { release(); }
});

test('manual server failure makes one exact request', async ({ page }) => {
  const requests = await fixture(page);
  await page.route('**/media/**', () => {});
  await page.goto('/watch/154587/1');
  const servers = await choices(page, 'Server');
  await expect(servers.getByRole('button', { name: 'Automatic', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await servers.getByRole('button', { name: 'Main', exact: true }).click();
  await expect.poll(() => requests.filter(request => request.serverId === 'main').length).toBe(1);
  await expect(page.locator('video')).toBeAttached();
  await page.locator('video').dispatchEvent('error');
  await expect(page.getByRole('alert')).toBeVisible();
  expect(requests.filter(request => request.serverId === 'main')).toHaveLength(1);
  expect(requests.at(-1)).toMatchObject({ provider: 'anikoto', serverId: 'main' });
});

test('failed availability checks keep providers selectable and local video accessible', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/v1/anime/*/availability*', route => route.abort());
  await page.goto('/watch/154587/1');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('Choose a local video')).toBeAttached();
  const providers = await choices(page, 'Provider');
  await expect(providers.getByRole('button', { name: 'Miruro', exact: true })).toBeEnabled();
});

test('provider configuration and audio preferences retain the existing controls', async ({ page }) => {
  await fixture(page);
  await page.goto('/settings/playback');
  await selectChoice(page.getByRole('combobox', { name: 'Preferred audio' }), 'dub');
  await page.reload();
  const audio = page.getByRole('combobox', { name: 'Preferred audio' });
  await expect(audio).toHaveAttribute('value', 'dub');
  await expect(audio.locator('.text-motion > [aria-hidden], [data-text-motion=off]')).toHaveText('Dubbed');
  await expect(page.locator('.provider-health-indicator')).toHaveCount(providerIds.length * 2);
  await expect(page.locator('[data-provider-id]')).toHaveCount(providerIds.length);
});

test('configuration failures retain unknown provider status', async ({ page }) => {
  await fixture(page);
  await page.route('**/api/v1/providers', route => route.abort());
  await page.goto('/settings/playback');
  await expect(page.locator('.provider-status-unknown')).toHaveCount(providerIds.length * 2);
});

test('server recovery restores position and playback speed', async ({ page }) => {
  await fixture(page);
  await page.route('**/media/**', () => {});
  await page.addInitScript(() => { HTMLMediaElement.prototype.play = function () { this.dataset.resumed = 'true'; return Promise.resolve(); }; });
  await page.route('**/api/v1/playback', route => {
    const request: PlaybackRequest = route.request().postDataJSON();
    const server = request.excluded?.length ? 'backup' : 'main';
    return route.fulfill({ json: { provider: 'anikoto', server: { id: server, name: server, audio: 'sub' }, episode: 1, audio: 'sub', sources: [{ url: '/media/' + server, type: 'webm' }], subtitles: [], attempts: [] } });
  });
  await page.goto('/watch/154587/1', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('video')).toHaveAttribute('src', '/media/main');
  await page.locator('video').evaluate(video => {
    Object.defineProperties(video, { duration: { value: 1200 }, currentTime: { value: 123, writable: true }, paused: { value: false } });
    video.playbackRate = 1.5;
    video.dispatchEvent(new Event('error'));
  });
  await expect(page.locator('video')).toHaveAttribute('src', '/media/backup');
  await page.locator('video').evaluate(video => {
    Object.defineProperties(video, { duration: { value: 1200 }, currentTime: { value: 0, writable: true } });
    video.dispatchEvent(new Event('loadedmetadata'));
  });
  await expect(page.locator('video')).toHaveJSProperty('currentTime', 123);
  await expect(page.locator('video')).toHaveJSProperty('playbackRate', 1.5);
  await expect(page.locator('video')).toHaveAttribute('data-resumed', 'true');
});
