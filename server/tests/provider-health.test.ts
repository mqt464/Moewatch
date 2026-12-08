import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProviderHealth } from '../provider-health';
import type { AnimeProvider } from '../providers/types';
import { ApiError } from '../infrastructure/errors';

const adapter = (overrides: Partial<AnimeProvider> = {}): AnimeProvider => ({
  id: 'reanime', name: 'Test', configured: true, website: 'https://example.com/',
  search: async () => [{ id: 'title', title: 'Naruto' }],
  match: async () => ({ status: 'not-found' }),
  episodes: async () => [{ id: 'episode', number: 1, kind: 'regular', audio: ['sub'] }],
  servers: async () => [{ id: 'server', name: 'Server', audio: 'sub' }],
  resolve: async () => ({ sources: [{ url: 'https://example.com/video.m3u8', type: 'hls' }], subtitles: [] }),
  ...overrides,
});
async function settled(service: ReturnType<typeof createProviderHealth>) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const state = service.read()[0];
    if (state.integration.status !== 'checking' && state.site.status !== 'checking') return state;
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  throw new Error('Health checks did not settle');
}

test('checks the complete adapter pipeline independently of website reachability and caches results', async t => {
  let searches = 0, resolutions = 0, sites = 0;
  const provider = adapter({ search: async () => { searches++; return [{ id: 'title', title: 'Naruto' }]; }, resolve: async () => { resolutions++; return { sources: [{ url: 'https://example.com/video.mp4', type: 'mp4' }], subtitles: [] }; } });
  const service = createProviderHealth([provider], async () => { sites++; return new Response('Online'); });
  t.after(() => service.close());
  assert.equal(service.read()[0].integration.status, 'checking');
  const state = await settled(service);
  assert.equal(state.integration.status, 'working');
  assert.equal(state.site.status, 'working');
  assert.ok(state.integration.checkedAt);
  for (let i = 0; i < 10; i++) service.read();
  assert.deepEqual([searches, resolutions, sites], [1, 1, 1]);
});

test('a live website does not conceal an adapter failure', async t => {
  const service = createProviderHealth([adapter({ resolve: async () => { throw new ApiError('UPSTREAM_ERROR', 'Broken parser'); } })], async () => new Response('Online'));
  t.after(() => service.close());
  const state = await settled(service);
  assert.equal(state.integration.status, 'failed');
  assert.equal(state.site.status, 'working');
});

test('blocked checks stay distinct from a website error', async t => {
  const service = createProviderHealth([adapter({ search: async () => { throw new ApiError('UPSTREAM_BLOCKED', 'Challenge'); } })], async () => new Response('Blocked', { status: 403 }));
  t.after(() => service.close());
  const state = await settled(service);
  assert.equal(state.integration.status, 'blocked');
  assert.equal(state.site.status, 'blocked');
  const down = createProviderHealth([adapter()], async () => new Response('Unavailable', { status: 503 }));
  t.after(() => down.close());
  const outage = await settled(down);
  assert.equal(outage.integration.status, 'working');
  assert.equal(outage.site.status, 'failed');
  assert.match(outage.site.detail, /503/);
  const challenge = createProviderHealth([adapter()], async () => new Response('<title>Just a moment...</title>'));
  t.after(() => challenge.close());
  assert.equal((await settled(challenge)).site.status, 'blocked');
});

test('enforces a deadline even when an adapter ignores cancellation', async t => {
  const service = createProviderHealth([adapter({ search: () => new Promise(() => {}) })], async () => { throw new Error('Network unreachable'); }, 300_000, 15);
  t.after(() => service.close());
  const state = await settled(service);
  assert.equal(state.integration.status, 'unreachable');
  assert.equal(state.site.status, 'unreachable');
});

test('empty results and unconfigured adapters never become healthy from configuration alone', async t => {
  const empty = createProviderHealth([adapter({ search: async () => [] })], async () => new Response('Online'));
  t.after(() => empty.close());
  assert.equal((await settled(empty)).integration.status, 'unknown');
  const off = createProviderHealth([adapter({ configured: false, search: async () => { throw new Error('Should not call'); } })], async () => new Response('Online'));
  t.after(() => off.close());
  const state = await settled(off);
  assert.equal(state.integration.status, 'unconfigured');
  assert.equal(state.site.status, 'working');
});

test('limits concurrent provider checks and aborts outstanding work on close', async () => {
  let running = 0, maximum = 0, cancelled = 0;
  const search: AnimeProvider['search'] = (_, signal) => new Promise((_, reject) => {
    running++; maximum = Math.max(maximum, running);
    signal.addEventListener('abort', () => { running--; cancelled++; reject(signal.reason); }, { once: true });
  });
  const service = createProviderHealth([adapter({ id: 'reanime', search }), adapter({ id: 'miruro', search }), adapter({ id: 'anipm', search })], async () => new Response('Online'));
  service.read(); service.read();
  assert.equal(maximum, 2);
  service.close();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(cancelled, 2);
  assert.equal(running, 0);
});

test('expired cached results are rechecked on the next read', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  let searches = 0;
  const service = createProviderHealth([adapter({ search: async () => { searches++; return [{ id: 'title', title: 'Naruto' }]; } })], async () => new Response('Online'), 10);
  t.after(() => service.close());
  await settled(service);
  t.mock.timers.setTime(1020);
  assert.equal(service.read()[0].integration.status, 'checking');
  await settled(service);
  assert.equal(searches, 2);
});
