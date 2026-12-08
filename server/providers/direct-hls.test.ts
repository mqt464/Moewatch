import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anizone, parseAnizoneJson } from './anizone';
import { kickassanime, parseKickassPlayer } from './kickassanime';
import { idEncode } from './common';
import { downloadRetryAfter, preparePlaylist } from '../infrastructure/media';
import { downloadRetryDelay } from '../download-media';

const signal = () => AbortSignal.timeout(10000);
const inline = (value: unknown, marker = 'items: JSON.parse(') => marker + "'" + JSON.stringify(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\u0022') + "')";
const master = '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japanese Commentary",LANGUAGE="ja",URI="commentary.m3u8"\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japanese Original",LANGUAGE="ja",URI="ja.m3u8"\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Japanese Remix",LANGUAGE="ja",URI="remix.m3u8"\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="English",LANGUAGE="English",URI="en.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=100,AUDIO="a"\nvideo.m3u8';
const player = (url = 'https://hls.krussdomi.com/manifest/abc/master.m3u8') => '<astro-island props="' + JSON.stringify({ manifest: [0, url], subtitles: [1, [[0, { src: [0, 'https://subst.krussdomi.com/en.vtt'], language: [0, 'en'], name: [0, 'English'] }]]] }).replace(/"/g, '&quot;') + '">';

test('downloads back off on CDN rate limits and honor bounded Retry-After values', () => {
  assert.equal(downloadRetryAfter(429, undefined), 30000);
  assert.equal(downloadRetryAfter(429, '45'), 45000);
  assert.equal(downloadRetryAfter(503, new Date(45000).toUTCString(), 0), 45000);
  assert.equal(downloadRetryAfter(429, '9999999999'), 60000);
  assert.equal(downloadRetryAfter(403, '45'), undefined);
  assert.equal(downloadRetryDelay({ retryAfterMs: 30000 }, 0), 30000);
  assert.equal(downloadRetryDelay({ retryAfterMs: NaN }, 1), 500);
});

test('HLS selects one original track per group, removes commentary, and fails closed on missing audio', () => {
  const selected = preparePlaylist(master, { audioLanguage: 'ja' });
  assert.match(selected, /Japanese Original/);
  assert.doesNotMatch(selected, /Commentary|Remix|English/);
  assert.equal((selected.match(/TYPE=AUDIO/g) ?? []).length, 1);
  assert.match(selected, /DEFAULT=YES,AUTOSELECT=YES/);
  assert.throws(() => preparePlaylist(master.replace(/LANGUAGE="ja"/g, 'LANGUAGE="fr"'), { audioLanguage: 'ja' }), { code: 'UNSUPPORTED_MEDIA' });
});

test('embedded JSON and Astro props are decoded as data and reject expressions and unsafe URLs', () => {
  assert.deepEqual(parseAnizoneJson(inline({ title: "Title's 日本語", src: 'https://example.com/a' }), 'items: JSON.parse('), { title: "Title's 日本語", src: 'https://example.com/a' });
  assert.throws(() => parseAnizoneJson("items: JSON.parse(function(){ throw 1 })", 'items: JSON.parse('), { code: 'UPSTREAM_ERROR' });
  assert.throws(() => parseAnizoneJson("items: JSON.parse('bad')", 'items: JSON.parse('), { code: 'UPSTREAM_ERROR' });
  assert.equal(parseKickassPlayer(player()).subtitles[0].language, 'en');
  for (const url of ['http://hls.krussdomi.com/a', 'https://hls.krussdomi.com.evil/a', 'https://user@hls.krussdomi.com/a', 'https://127.0.0.1/a']) assert.throws(() => parseKickassPlayer(player(url)), { code: 'UPSTREAM_BLOCKED' });
});

test('AniZone contract preserves identity, unknown catalogue audio, captions and fresh audio validation', async t => {
  let dub = true;
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    let body: string;
    if (url.pathname === '/anime' && url.search) body = inline([{ slug: 'show', main_title: 'Example', title_list: { 5: 'Example' }, start_year: 2024, type: 'TV Series' }]);
    else if (url.pathname === '/anime/show') body = inline([{ slug: '1', videos_count: 1, type: 'Regular Episode', title_list: { 5: 'Pilot' } }, { slug: '2', videos_count: 0 }]);
    else if (url.pathname === '/anime/show/1') body = inline({ src: 'https://seiryuu.vid-cdn.xyz/test/master.m3u8', subtitles: [{ title: 'English', language: 'en', format: 'ass', file: 'https://seiryuu.vid-cdn.xyz/test/en.ass' }] }, 'vidstackPlayer(JSON.parse(');
    else body = dub ? master : master.replace('LANGUAGE="English"', 'LANGUAGE="fr"');
    return new Response(body);
  });
  const match = await anizone.match({ id: 1, title: 'Example', romaji: 'Example', year: 2024, format: 'TV', episodes: 2 }, signal());
  assert.equal(match.status, 'matched');
  const eps = await anizone.episodes('show', signal());
  assert.equal(eps.length, 1);
  assert.equal(eps[0].audioStatus, 'unknown');
  const servers = await anizone.servers(eps[0].id, signal());
  assert.deepEqual(servers.map(server => server.audio), ['sub', 'dub']);
  const playback = await anizone.resolve(servers[1].id, signal());
  assert.equal(playback.audioLanguage, 'en');
  assert.equal(playback.subtitles[0].format, 'ass');
  dub = false;
  await assert.rejects(anizone.resolve(servers[1].id, signal()), { code: 'UNAVAILABLE' });
  for (const value of ['bad', idEncode(null), idEncode({ title: '../escape', slug: '1', number: 1 })]) await assert.rejects(anizone.servers(value, signal()), { code: 'INVALID_REQUEST' });
});

test('KickAssAnime paginates episodes, discovers English in a Japanese master, and propagates Referer', async t => {
  const visited: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string, options?: RequestInit) => {
    const url = new URL(input); visited.push(url.pathname + url.search);
    if (url.hostname === 'hls.krussdomi.com') { assert.equal(new Headers(options?.headers).get('referer'), 'https://krussdomi.com/'); return new Response(master); }
    if (url.hostname === 'krussdomi.com') return new Response(player());
    let data: unknown;
    if (url.pathname === '/api/search') { assert.equal(options?.method, 'POST'); assert.deepEqual(JSON.parse(String(options?.body)), { query: 'Example' }); data = [{ slug: 'example', title: 'Example', year: 2024, type: 'tv' }]; }
    else if (url.pathname === '/api/show/example') data = { slug: 'example', locales: ['ja-JP', 'en-US'] };
    else if (url.pathname.endsWith('/episodes')) {
      const number = Number(url.searchParams.get('ep'));
      data = { pages: [{ eps: [1] }, { eps: [2] }], result: [{ episode_number: number, slug: `ep${number}`, title: 'Pilot' }] };
    } else {
      const number = url.pathname.includes('ep-2-') ? 2 : 1;
      data = { show_slug: 'example', episode_number: number, slug: `ep${number}`, language: 'ja-JP', servers: [{ src: 'https://krussdomi.com/cat-player/player?id=123' }] };
    }
    // The English route deliberately has no servers, as observed live.
    if (url.searchParams.get('lang') === 'en-US') data = { pages: [], result: [] };
    return Response.json(data);
  });
  assert.equal((await kickassanime.search('Example', signal()))[0].id, 'example');
  const eps = await kickassanime.episodes('example', signal());
  assert.equal(eps.length, 2);
  assert.ok(visited.includes('/api/show/example/episodes?ep=2&lang=ja-JP'));
  const servers = await kickassanime.servers(eps[0].id, signal());
  assert.deepEqual(servers.map(server => server.audio), ['sub', 'dub']);
  const result = await kickassanime.resolve(servers[1].id, signal());
  assert.equal(result.audioLanguage, 'en');
  assert.deepEqual(result.headers, { Referer: 'https://krussdomi.com/', Origin: 'https://krussdomi.com' });
  await assert.rejects(kickassanime.servers(idEncode({ title: 'example', number: 1, routes: [{ slug: 'ep1', locale: 'fr' }] }), signal()), { code: 'INVALID_REQUEST' });
});

test('AniZone follows signed Livewire pagination without a browser and rejects repeated cursors', async t => {
  let repeated = false;
  const row = (number: number) => ({ slug: String(number), videos_count: 1, type: 'Regular Episode' });
  const snapshot = JSON.stringify({ memo: { name: 'pages.anime-detail' } });
  t.mock.method(globalThis, 'fetch', async (input: string, options?: RequestInit) => {
    if (new URL(input).pathname === '/livewire/update') {
      const body = JSON.parse(String(options?.body));
      assert.equal(body._token, 'csrf');
      assert.equal(body.components[0].snapshot, snapshot);
      assert.deepEqual(body.components[0].calls[0], { path: '', method: 'loadPage', params: ['cursor1'] });
      assert.equal(new Headers(options?.headers).get('cookie'), 'session=test');
      return Response.json({ components: [{ snapshot, effects: { dispatches: [{ name: 'items-loaded', params: { items: [row(25)], nextCursor: repeated ? 'cursor1' : null, hasMore: repeated } }] } }] });
    }
    return new Response(inline([row(1)]) + ` nextCursor: 'cursor1', hasMore: true <meta name="csrf-token" content="csrf"><div wire:snapshot="${snapshot.replace(/"/g, '&quot;')}">`, { headers: { 'Set-Cookie': 'session=test; Secure; HttpOnly' } });
  });
  assert.deepEqual((await anizone.episodes('show', signal())).map(row => row.number), [1, 25]);
  repeated = true;
  await assert.rejects(anizone.episodes('show', signal()), { code: 'UPSTREAM_ERROR' });
  const controller = new AbortController(); controller.abort();
  await assert.rejects(anizone.servers(idEncode({ title: 'show', slug: '1', number: 1 }), controller.signal));
});
