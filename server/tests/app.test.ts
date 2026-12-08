import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { get } from 'node:http';
import type { AnimeProvider } from '../providers/types';
import type { Anime } from '../../src/catalog';
import { createServer } from '../app';
import { createMediaProxy } from '../infrastructure/media';
import { ApiError } from '../infrastructure/errors';
import { mkissa } from '../providers/mkissa';

const anime: Anime = { id: 1, title: 'Example', romaji: 'Example', description: '', cover: '', banner: '', year: 2024, format: 'TV', episodes: 12, duration: 24, score: 80, genres: ['Action'], status: 'FINISHED', studios: [], characters: [], related: [] };
const catalog = { async search() { return [anime]; }, async anime(id: number) { return id === 1 ? anime : null; } };

function provider(id: AnimeProvider['id'], resolveUrl = 'http://8.8.8.8/video.m3u8'): AnimeProvider {
  return {
    id, name: id, configured: true,
    async search() { return []; },
    async match() { return { status: 'matched', title: { id: 'title', title: 'Example' } }; },
    async episodes() { return [{ id: 'episode-1', number: 1, kind: 'regular', audio: ['sub', 'dub'] }]; },
    async servers() { return [{ id: `${id}-server`, name: 'Main', audio: 'sub' }]; },
    async resolve() { return { sources: [{ url: resolveUrl, type: 'hls' }], subtitles: [], mediaEncryption: { type: 'gotaku', keySeed: Buffer.alloc(32, 1).toString('base64url'), segmentBytes: 8192 }, playlistKey: Buffer.alloc(32, 7).toString('base64'), audioLanguage: 'ja', headers: { Referer: 'https://example.org', Authorization: 'secret' } }; },
  };
}

const server = createServer({ episodeMetadata: async anime => anime, catalog, providers: [provider('reanime', 'http://127.0.0.1/video.m3u8'), provider('anikoto')] });
let root = '';
before(async () => {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  root = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test('provider health has its own endpoint and reports unknown when a sample cannot be tested', async () => {
  const initial = await fetch(`${root}/api/v1/providers/health`);
  assert.equal(initial.status, 200);
  const body = await initial.json();
  assert.equal(body.cacheMs, 300_000);
  assert.equal(body.providers.length, 2);
  let state = body;
  for (let attempt = 0; attempt < 20 && state.providers.some((entry: { integration: { status: string } }) => entry.integration.status === 'checking'); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 2));
    state = await (await fetch(`${root}/api/v1/providers/health`)).json();
  }
  assert.equal(state.providers[0].integration.status, 'unknown');
  assert.equal(state.providers[0].site.status, 'unknown');
});

test('Discord presence validates requests and does not claim a paused player', async () => {
  const post = (body: unknown, headers = { 'content-type': 'application/json' }) => fetch(`${root}/api/v1/discord/presence`, { method: 'POST', headers, body: JSON.stringify(body) });
  assert.equal((await post({})).status, 400);
  assert.equal((await post({ session: 42, clear: true })).status, 400);
  assert.equal((await post({}, { 'content-type': 'text/plain' })).status, 415);
  const response = await post({ session: 'test-viewer', animeId: 1, episode: 1, time: 10, duration: 1440, rate: 1, paused: true });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { accepted: false });
  assert.equal((await post({ session: 'test-viewer', clear: true })).status, 200);
});

test('presence selects the SDK only when watch party is explicitly enabled', async t => {
  const activities: Array<object | null> = [];
  const instance = createServer({ catalog, providers: [], discordParty: {
    subscribe() { return () => {}; }, async advertise() {}, async send() {}, async leave() {}, close() {},
    async presence(activity) { activities.push(activity); },
  } });
  await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve));
  t.after(() => instance.close());
  const address = instance.address();
  assert.ok(address && typeof address !== 'string');
  const post = (body: object) => fetch(`http://127.0.0.1:${address.port}/api/v1/discord/presence`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const playback = { session: 'mode-test', animeId: 1, episode: 1, time: 10, duration: 1440, rate: 1, paused: true };
  for (const watchParty of [undefined, false]) {
    await post({ ...playback, watchParty });
    assert.equal(activities.length, 0);
  }
  assert.deepEqual(await (await post({ ...playback, watchParty: true })).json(), { accepted: true });
  assert.equal(activities.length, 1);
  await post({ session: playback.session, clear: true });
  assert.equal(activities.at(-1), null);
});

test('watchparty routes stay disabled without the native SDK and reject invalid controls', async () => {
  const state = await (await fetch(`${root}/api/v1/discord/party`)).json();
  assert.equal(state.enabled, false);
  assert.deepEqual(state.members, []);
  const diagnostics = await fetch(`${root}/api/v1/discord/party/diagnostics`);
  assert.equal(diagnostics.status, 200);
  assert.deepEqual(await diagnostics.json(), { hasPlayback: false, connection: null });
  const post = (path: string, body: unknown) => fetch(`${root}/api/v1/discord/party/${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal((await post('action', {})).status, 400);
  assert.equal((await post('playback', { animeId: -1 })).status, 400);
  assert.equal((await post('leave', {})).status, 200);
});

test('catalog and anime response contract', async () => {
  const catalogResult = await (await fetch(`${root}/api/v1/catalog?genre=Action`)).json();
  assert.deepEqual(catalogResult, { anime: [anime] });
  const missing = await (await fetch(`${root}/api/v1/anime/2`)).json();
  assert.deepEqual(missing, { anime: null });
});

test('availability and canonical episode routes', async () => {
  const availability = await (await fetch(`${root}/api/v1/anime/1/availability`)).json();
  assert.equal(availability.providers.length, 2);
  assert.equal(availability.providers[0].status, 'available');
  const episodes = await (await fetch(`${root}/api/v1/anime/1/episodes?provider=anikoto&audio=dub`)).json();
  assert.equal(episodes.episodes[0].id, 'episode-1');
  const servers = await (await fetch(`${root}/api/v1/anime/1/episodes/1/servers?provider=anikoto&audio=sub`)).json();
  assert.equal(servers.episodeId, 'episode-1');
});

test('playback records failed server and returns opaque media URL', async () => {
  const response = await fetch(`${root}/api/v1/playback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ animeId: 1, episode: 1, audio: 'sub' }) });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.provider, 'anikoto');
  assert.equal(result.attempts[0].code, 'UPSTREAM_BLOCKED');
  assert.match(result.sources[0].url, /^\/media\/[A-Za-z0-9_-]+$/);
  assert.equal(JSON.stringify(result).includes('Authorization'), false);
  assert.equal(JSON.stringify(result).includes('8.8.8.8'), false);
  assert.equal(result.playlistKey, undefined);
  assert.equal(result.audioLanguage, undefined);
  assert.equal(result.mediaEncryption, undefined);
  assert.equal(JSON.stringify(result).includes(Buffer.alloc(32, 7).toString('base64')), false);
});

test('media token creation rejects private hosts and credentials', async () => {
  const media = createMediaProxy();
  await assert.rejects(media.issue('http://127.0.0.1/stream'), { code: 'UPSTREAM_BLOCKED' });
  await assert.rejects(media.issue('https://user:pass@8.8.8.8/stream'), { code: 'UNSUPPORTED_MEDIA' });
});

test('availability keeps other providers when a match is ambiguous', async () => {
  const ambiguous: AnimeProvider = { ...provider('miruro'), async match() { return { status: 'ambiguous', candidates: [{ id: 'a', title: 'Example' }, { id: 'b', title: 'Example' }] }; } };
  const instance = createServer({ episodeMetadata: async anime => anime, catalog, providers: [ambiguous, provider('anikoto')] });
  await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve));
  try {
    const address = `http://127.0.0.1:${(instance.address() as AddressInfo).port}`;
    const result = await (await fetch(`${address}/api/v1/anime/1/availability`)).json();
    assert.equal(result.providers[0].status, 'ambiguous');
    assert.equal(result.providers[0].error.code, 'AMBIGUOUS_MATCH');
    assert.equal(result.providers[1].status, 'available');
  } finally { instance.close(); }
});

test('API rejects cross-origin requests and unknown Host headers', async () => {
  const response = await fetch(`${root}/api/v1/providers`, { headers: { Origin: 'https://untrusted.example' } });
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  const rebinding = await new Promise<number | undefined>((resolve, reject) => {
    get(`${root}/api/v1/providers`, { headers: { Host: 'untrusted.example' } }, response => { response.resume(); resolve(response.statusCode); }).on('error', reject);
  });
  assert.equal(rebinding, 403);
});

test('automatic servers recover while manual servers stay exact without switching audio', async () => {
  const source = provider('anikoto');
  source.servers = async () => [{ id: 'bad', name: 'Bad', audio: 'dub' }, { id: 'good', name: 'Good', audio: 'dub' }, { id: 'sub-only', name: 'Sub', audio: 'sub' }];
  const resolved: string[] = [];
  source.resolve = async id => {
    resolved.push(id);
    if (id === 'bad') throw new ApiError('UPSTREAM_BLOCKED', 'Server blocked');
    return { sources: [{ url: 'https://8.8.8.8/stream.m3u8', type: 'hls' }], subtitles: [] };
  };
  const instance = createServer({ episodeMetadata: async anime => anime, catalog, providers: [source] });
  await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${(instance.address() as AddressInfo).port}/api/v1/playback`;
  try {
    const request = { animeId: 1, episode: 1, provider: 'anikoto', audio: 'dub' };
    const response = await fetch(endpoint, { method: 'POST', body: JSON.stringify(request) });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.audio, 'dub');
    assert.equal(result.server.id, 'good');
    assert.deepEqual(resolved, ['bad', 'good']);
    assert.equal(result.attempts[0].code, 'UPSTREAM_BLOCKED');
    assert.ok(result.expiresAt > Date.now() + 60 * 60_000);
    resolved.length = 0;
    const strict = await fetch(endpoint, { method: 'POST', body: JSON.stringify({ ...request, serverId: 'bad', fallback: true }) });
    assert.equal(strict.status, 503);
    assert.deepEqual(resolved, ['bad']);
  } finally { instance.closeAllConnections(); await new Promise<void>(resolve => instance.close(() => resolve())); }
});

test('unknown catalogue audio requires an actual matching server and never downgrades a dub', async () => {
  const unknown = provider('miruro');
  unknown.episodes = async () => [{ id: 'unknown', number: 1, kind: 'regular', audio: [], audioStatus: 'unknown' }];
  const resolved: string[] = [];
  unknown.resolve = async id => { resolved.push(id); return { sources: [{ url: 'https://8.8.8.8/test.mp4', type: 'mp4' }], subtitles: [] }; };
  for (const dubAvailable of [false, true]) {
    unknown.servers = async () => [{ id: 'sub-only', name: 'Sub', audio: 'sub' }, ...(dubAvailable ? [{ id: 'dub', name: 'Dub', audio: 'dub' as const }] : [])];
    const instance = createServer({ catalog, providers: [unknown] });
    await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve));
    const root = `http://127.0.0.1:${(instance.address() as AddressInfo).port}/api/v1`;
    try {
      const post = () => fetch(`${root}/playback`, { method: 'POST', body: JSON.stringify({ animeId: 1, episode: 1, provider: 'miruro', audio: 'dub', fallback: false }) });
      const playback = await post();
      assert.equal(playback.status, dubAvailable ? 200 : 503);
      assert.deepEqual(resolved, dubAvailable ? ['dub'] : []);
      if (dubAvailable) assert.equal((await playback.json()).audio, 'dub');
      const response = await fetch(`${root}/anime/1/episodes?provider=miruro&audio=dub`);
      assert.equal((await response.json()).episodes.length, 1);
    } finally { instance.closeAllConnections(); await new Promise<void>(resolve => instance.close(() => resolve())); }
  }
});

test('AniSkip endpoint rejects invalid identity and runtime before contacting upstreams', async () => {
 for (const path of ['anime/1/skip-times/1','anime/1/skip-times/1?duration=Infinity','anime/1/skip-times/1?duration=-1','anime/1/skip-times/1?duration=86401','anime/0/skip-times/1?duration=100']) {
  const response=await fetch(`${root}/api/v1/${path}`);assert.equal(response.status,400);assert.equal((await response.json()).error.code,'INVALID_REQUEST');
 }
});

test('series details enrich episode fields while search and playback availability bypass enrichment', async () => {
  let enrichments = 0;
  const instance = createServer({ catalog, providers: [], episodeMetadata: async anime => {
    enrichments++;
    return { ...anime, episodeArtwork: [{ number: 1, title: 'Enriched episode', thumbnail: 'https://example.com/episode.jpg' }] };
  } });
  await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${(instance.address() as AddressInfo).port}/api/v1`;
  try {
    await fetch(`${endpoint}/catalog`); assert.equal(enrichments, 0);
    const result = await (await fetch(`${endpoint}/anime/1`)).json();
    assert.equal(result.anime.episodeArtwork[0].title, 'Enriched episode');
    await fetch(`${endpoint}/anime/1/availability`); assert.equal(enrichments, 1);
  } finally { instance.closeAllConnections(); await new Promise<void>(resolve => instance.close(() => resolve())); }
});

test('thumbnail source order prefers providers over metadata and caches provider resolution', async () => {
  let resolutions = 0;
  const source = provider('anikoto');
  source.resolve = async () => { resolutions++; return { sources: [], subtitles: [], thumbnail: 'https://8.8.8.8/episode.jpg', headers: { Referer: 'https://player.example/' } }; };
  let metadataImage = true;
  const instance = createServer({ catalog, providers: [source], episodeMetadata: async anime => ({ ...anime, episodeArtwork: metadataImage ? [{ number: 1, title: 'Metadata', thumbnail: 'https://8.8.8.8/kitsu.jpg' }] : [] }) });
  await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${(instance.address() as AddressInfo).port}/api/v1/anime/1/episodes/1/thumbnail`;
  try {
    let response = await fetch(endpoint, { redirect: 'manual' });
    assert.equal(response.status, 302); assert.equal(resolutions, 1);
    assert.match(response.headers.get('location')!, /^\/media\/[\w-]+$/);
    metadataImage = false;
    response = await fetch(endpoint, { redirect: 'manual' });
    assert.equal(response.status, 302); assert.equal(resolutions, 1);
    const first = response.headers.get('location');
    response = await fetch(endpoint, { redirect: 'manual' });
    assert.equal(response.headers.get('location'), first); assert.equal(resolutions, 1);
    assert.ok(!JSON.stringify([...response.headers]).includes('player.example'));
    assert.ok(!JSON.stringify([...response.headers]).includes('8.8.8.8'));
  } finally { instance.closeAllConnections(); await new Promise<void>(resolve => instance.close(() => resolve())); }
});

test('thumbnail priority follows settings and falls back to metadata', async () => {
  const calls: string[] = [];
  const first = provider('anikoto'), second = provider('reanime');
  first.resolve = async () => { calls.push('anikoto'); return { sources: [], subtitles: [] }; };
  second.resolve = async () => { calls.push('reanime'); return { sources: [], subtitles: [], thumbnail: 'https://8.8.8.8/provider.jpg' }; };
  let enrichments = 0;
  const instance = createServer({ catalog, providers: [first, second], episodeMetadata: async anime => {
    enrichments++;
    return { ...anime, episodeArtwork: [{ number: 1, title: '', thumbnail: 'https://8.8.8.8/fallback.jpg' }] };
  } });
  await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${(instance.address() as AddressInfo).port}/api/v1/anime/1/episodes/1/thumbnail`;
  try {
    assert.equal((await fetch(endpoint + '?providerOrder=reanime,anikoto', { redirect: 'manual' })).status, 302);
    assert.deepEqual(calls, ['reanime']); assert.equal(enrichments, 0);
    assert.equal((await fetch(endpoint + '?providerOrder=anikoto,reanime', { redirect: 'manual' })).status, 302);
    assert.deepEqual(calls, ['reanime', 'anikoto', 'reanime']);
    assert.equal((await fetch(endpoint + '?provider=anikoto', { redirect: 'manual' })).status, 302);
    assert.equal(enrichments, 1);
    assert.equal((await fetch(endpoint + '?providerOrder=invalid')).status, 400);
    assert.equal((await fetch(endpoint + '?providerOrder=anikoto,anikoto')).status, 400);
  } finally { instance.closeAllConnections(); await new Promise<void>(resolve => instance.close(() => resolve())); }
});

test('thumbnail lookup rejects private images and caches unavailable results without breaking detail pages', async () => {
  let resolutions = 0;
  const source = provider('anikoto');
  source.resolve = async () => { resolutions++; return { sources: [], subtitles: [], thumbnail: 'http://127.0.0.1/private.jpg' }; };
  const instance = createServer({ catalog, providers: [source], episodeMetadata: async anime => anime });
  await new Promise<void>(resolve => instance.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${(instance.address() as AddressInfo).port}/api/v1`;
  try {
    for (let i = 0; i < 2; i++) assert.equal((await fetch(`${endpoint}/anime/1/episodes/1/thumbnail`)).status, 404);
    assert.equal(resolutions, 1);
    assert.equal((await fetch(`${endpoint}/anime/1`)).status, 200);
    assert.equal((await fetch(`${endpoint}/anime/1/episodes/0/thumbnail`)).status, 400);
    assert.equal((await fetch(`${endpoint}/anime/1/episodes/10001/thumbnail`)).status, 404);
  } finally { instance.closeAllConnections(); await new Promise<void>(resolve => instance.close(() => resolve())); }
});


test('MKissa is configured and returns opaque direct MP4 playback through production API routes', async t => {
  t.mock.method(mkissa, 'match', async () => ({ status: 'matched', title: { id: 'fixture', title: 'Example' } }));
  t.mock.method(mkissa, 'episodes', async () => [{ id: 'episode-1', number: 1, kind: 'regular', audio: ['sub'] }]);
  t.mock.method(mkissa, 'servers', async () => [{ id: 'server-1', name: 'MKissa Yt-mp4', audio: 'sub' }]);
  t.mock.method(mkissa, 'resolve', async () => ({ sources: [{ url: 'https://8.8.8.8/fixture.mp4?Authorization=private', type: 'mp4' }],
    subtitles: [], headers: { Referer: 'https://filelotion.fyi/' } }));
  const app = createServer({ catalog, providers: [mkissa], episodeMetadata: async anime => anime });
  await new Promise<void>(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => app.close(error => error ? reject(error) : resolve())));
  const base = 'http://127.0.0.1:' + (app.address() as AddressInfo).port + '/api/v1/';
  const status = await (await fetch(base + 'providers')).json();
  assert.equal(status.providers[0].configured, true);
  assert.equal(status.providers[0].status, 'configured');
  const availability = await (await fetch(base + 'anime/1/availability')).json();
  assert.equal(availability.providers[0].status, 'available');
  const playback = await fetch(base + 'playback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ animeId: 1, episode: 1, provider: 'mkissa', fallback: false }) });
  assert.equal(playback.status, 200);
  const result = await playback.json();
  assert.equal(result.provider, 'mkissa');
  assert.equal(result.sources[0].type, 'mp4');
  assert.match(result.sources[0].url, /^\/media\/[A-Za-z0-9_-]+$/);
  assert(!JSON.stringify(result).includes('private'));
});

test('automatic playback follows saved priority before trying registry order', async () => {
  const response = await fetch(`${root}/api/v1/playback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ animeId: 1, episode: 1, providerOrder: ['anikoto', 'reanime'] }) });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.provider, 'anikoto');
  assert.deepEqual(result.attempts, []);
});

test('playback rejects unknown and duplicate provider priorities', async () => {
  for (const providerOrder of [['unknown'], ['anikoto', 'anikoto'], 'anikoto']) {
    const response = await fetch(`${root}/api/v1/playback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ animeId: 1, episode: 1, providerOrder }) });
    assert.equal(response.status, 400);
  }
});

 test('manual provider never switches and Auto ignores the legacy fallback flag', async () => {
  const post = (body: object) => fetch(root + '/api/v1/playback', { method: 'POST', body: JSON.stringify({ animeId: 1, episode: 1, ...body }) });
  assert.equal((await post({ provider: 'reanime', fallback: true })).status, 503);
  const automatic = await post({ provider: 'auto', fallback: false });
  assert.equal(automatic.status, 200);
  assert.equal((await automatic.json()).provider, 'anikoto');
  assert.equal((await post({ excluded: ['anikoto:anikoto-server'] })).status, 503);
  for (const excluded of ['bad', [42], Array(101).fill('x')]) assert.equal((await post({ excluded })).status, 400);
});

test('availability can check one provider independently', async () => {
  const response = await fetch(root + '/api/v1/anime/1/availability?provider=anikoto');
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).providers.map((entry: { provider: string }) => entry.provider), ['anikoto']);
});
