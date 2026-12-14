import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCipheriv, randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { AccountService } from '../account';
import { anilist, AniListClient } from '../infrastructure/anilist';

test('offline sync and favourite simulations preserve results and reduce repeated work', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'moewatch-efficiency-'));
  const previous = process.env.MOEWATCH_SESSION_FILE;
  process.env.MOEWATCH_SESSION_FILE = join(directory, 'sessions.json');
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const key = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const sessionId = 'a'.repeat(43);
  const data = Buffer.concat([cipher.update(JSON.stringify([[sessionId, { accessToken: 'efficiency-token', expiresAt: now + 86400000, user: { id: 1, name: 'User', avatar: '' } }]])), cipher.final()]);
  writeFileSync(join(directory, 'session-key.bin'), key);
  writeFileSync(process.env.MOEWATCH_SESSION_FILE, JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }));
  const request = new IncomingMessage(new Socket());
  request.headers = { cookie: `moewatch_session=${sessionId}`, 'x-moewatch-account': '1', 'x-moewatch-refresh': '1', 'x-moewatch-metadata-refresh': '0' };
  const client = new AniListClient();
  t.mock.method(anilist, 'request', client.request.bind(client));
  let progress = 0, size = 250, fullReads = 0, compactReads = 0, bytes = 0, fullBytes = 0, membershipReads = 0, blockedReads = 0, favourite = false, favouriteCount = 50;
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, options?: RequestInit) => {
    assert.equal(String(url), 'https://graphql.anilist.co');
    const { query, variables } = JSON.parse(String(options?.body));
    assert.equal([...query].filter(c => c === '{').length, [...query].filter(c => c === '}').length);
    if (query.includes('MediaListCollection')) {
      assert.doesNotMatch(query, /\.\.\.\s*@include/, 'AniList rejects untyped inline fragments with HTTP 500');
      const details = query.includes('title {');
      const entries = Array.from({ length: size }, (_, index) => ({ id: index + 1, mediaId: index + 1, progress, status: 'CURRENT', updatedAt: 100 + progress, media: details ? { id: index + 1, title: { romaji: `Anime ${index + 1}` }, description: 'Description '.repeat(100), characters: { edges: [] }, relations: { edges: [] } } : { id: index + 1 } }));
      const body = { data: { MediaListCollection: { hasNextChunk: false, lists: [{ entries }, { entries: entries.slice(0, 1) }] } } };
      const length = Buffer.byteLength(JSON.stringify(body));
      bytes += length;
      if (details) { fullReads++; fullBytes = length; } else compactReads++;
      return Response.json(body);
    }
    if (query.includes('FavouriteState')) { membershipReads++; return Response.json({ data: { Media: { isFavouriteBlocked: false }, Viewer: { favourites: { anime: { nodes: variables.page === 1 ? Array.from({ length: favouriteCount }, (_, i) => ({ id: 1000 + i })) : favourite ? [{ id: 1 }] : [], pageInfo: { hasNextPage: favouriteCount > 0 && variables.page === 1 } } } } } }); }
    if (query.includes('FavouriteBlocked')) { blockedReads++; return Response.json({ data: { Media: { isFavouriteBlocked: false } } }); }
    if (query.includes('ToggleFavourite')) { favourite = !favourite; return Response.json({ data: { ToggleFavourite: { __typename: 'Favourites' } } }); }
    throw Error(`Unexpected query ${query}`);
  });
  try {
    const service = new AccountService();
    for (let i = 0; i < 20; i++) {
      progress = i;
      const entries = await service.list(request, new AbortController().signal);
      assert.equal(entries.length, 250);
      assert.equal(entries[0].progress, i);
      assert.equal(entries[0].anime.title, 'Anime 1');
    }
    assert.equal(fullReads, 1); assert.equal(compactReads, 19);
    console.log(JSON.stringify({ simulation: '20 syncs, 250 titles, within three minutes', baselineResponseBytes: fullBytes * 20, responseBytes: bytes, fullReads, compactReads }));
    request.headers['x-moewatch-metadata-refresh'] = '1';
    await service.list(request, new AbortController().signal);
    assert.equal(fullReads, 2, 'manual refresh fetches details');
    request.headers['x-moewatch-metadata-refresh'] = '0';
    size++;
    assert.equal((await service.list(request, new AbortController().signal)).length, 251);
    assert.equal(fullReads, 3, 'new titles trigger full hydration');
    now += 180001;
    await service.list(request, new AbortController().signal);
    assert.equal(fullReads, 4, 'compact reads do not extend detail freshness');
    for (let id = 1; id <= 10; id++) assert.equal((await service.favourite(request, id, new AbortController().signal)).isFavourite, false);
    assert.equal(membershipReads, 2); assert.equal(blockedReads, 9);
    console.log(JSON.stringify({ simulation: '10 different titles, 50 favourites, absent targets', baselineRequests: 20, requests: membershipReads + blockedReads }));
    assert.equal((await service.favourite(request, 1, new AbortController().signal, true)).isFavourite, true);
    assert.equal((await service.favourite(request, 1, new AbortController().signal)).isFavourite, true, 'toggle invalidates membership');
    favouriteCount = 0; favourite = false; now += 180001;
    const beforeSmall = membershipReads + blockedReads;
    for (let id = 20; id < 30; id++) await service.favourite(request, id, new AbortController().signal);
    assert.equal(membershipReads + blockedReads - beforeSmall, 10, 'small favourite lists add no requests');
  } finally {
    t.mock.restoreAll();
    if (previous === undefined) delete process.env.MOEWATCH_SESSION_FILE; else process.env.MOEWATCH_SESSION_FILE = previous;
    rmSync(directory, { recursive: true, force: true });
  }
});
