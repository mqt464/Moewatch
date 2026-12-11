// Run with: node --import ./scripts/block-live-anilist.mjs --import tsx scripts/simulate-anilist.mts
import assert from 'node:assert/strict';
import { createCipheriv, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mock } from 'node:test';
import type { IncomingMessage } from 'node:http';
import { AccountService } from '../server/account';
import { AniListClient, anilist } from '../server/infrastructure/anilist';

const baselineRef = 'fe9e5a4586c112a6b16a6a08d6275591ae96ea95';
const baselinePath = resolve('server', `.anilist-before-${randomBytes(8).toString('hex')}.ts`);
const directory = mkdtempSync(join(tmpdir(), 'moewatch-anilist-simulation-'));
const previousSessionFile = process.env.MOEWATCH_SESSION_FILE;
const originalFetch = globalThis.fetch;
const results: { users: number; titles: number; before: number; after: number; reduction: number }[] = [];

try {
  writeFileSync(baselinePath, execFileSync('git', ['show', `${baselineRef}:server/account.ts`], { encoding: 'utf8' }));
  const { AccountService: Before } = await import(pathToFileURL(baselinePath).href);
  for (const titles of [50, 250, 1000]) {
    for (const users of [10, 20, 30]) {
      const counts: number[] = [];
      for (const before of [true, false]) {
        let now = 1_800_000_000_000;
        const client = new AniListClient(() => now);
        const requestMock = mock.method(anilist, 'request', client.request.bind(client));
        let calls = 0;
        const remote = Array.from({ length: users }, (_, user) => Array.from({ length: titles }, (_, index) => ({
          id: user * 10000 + index + 1, mediaId: index + 1, status: 'CURRENT', progress: 2, updatedAt: 100,
          media: { id: index + 1, title: { romaji: `Anime ${index + 1}` } },
        })));
        const sessionId = (user: number) => 'session' + String(user).padStart(36, '0');
        const sessions = Array.from({ length: users }, (_, user) => [sessionId(user), {
          accessToken: `token-${user}`, expiresAt: Date.now() + 86400000,
          user: { id: user + 1, name: `User ${user + 1}`, avatar: '' },
        }]);
        const key = randomBytes(32), iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', key, iv);
        const data = Buffer.concat([cipher.update(JSON.stringify(sessions)), cipher.final()]);
        writeFileSync(join(directory, 'session-key.bin'), key);
        process.env.MOEWATCH_SESSION_FILE = join(directory, 'sessions.json');
        writeFileSync(process.env.MOEWATCH_SESSION_FILE, JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }));
        globalThis.fetch = async (input, init) => {
          assert.equal(String(input), 'https://graphql.anilist.co', 'simulation must never forward network calls');
          calls++;
          const { query, variables } = JSON.parse(String(init?.body));
          assert.equal([...query].filter(char => char === '{').length, [...query].filter(char => char === '}').length, 'balanced GraphQL selection');
          const token = new Headers(init?.headers).get('Authorization');
          assert.match(token ?? '', /^Bearer token-\d+$/);
          const user = Number(token!.split('-').at(-1));
          const entries = remote[user];
          if (query.includes('SaveMediaListEntry')) {
            const item = entries.find(entry => entry.mediaId === variables.mediaId)!;
            item.progress = variables.progress;
            item.updatedAt = now / 1000;
            return Response.json({ data: { SaveMediaListEntry: item } });
          }
          if (query.includes('MediaListCollection')) {
            assert.match(query, /perChunk: 500/);
            const offset = (variables.chunk - 1) * 500;
            const chunk = entries.slice(offset, offset + 500);
            // Include both duplicated custom entries and titles present only in custom lists.
            return Response.json({ data: { MediaListCollection: { hasNextChunk: offset + 500 < entries.length,
              lists: [{ entries: chunk.slice(0, 250) }, { entries: [...chunk.slice(0, 1), ...chunk.slice(250)] }],
            } } });
          }
          assert.match(query, /perPage: 50/);
          const offset = (variables.page - 1) * 50;
          return Response.json({ data: { Page: { pageInfo: { hasNextPage: offset + 50 < entries.length }, mediaList: entries.slice(offset, offset + 50) } } });
        };
        try {
          const service = before ? new Before() : new AccountService();
          for (let tick = 0; tick < 20; tick++) {
            // Just beyond expiry: model an active hour with 20 upstream reconciliations.
            now += 180001;
            for (let user = 0; user < users; user++) {
              const headers = { cookie: `moewatch_session=${sessionId(user)}`, 'x-moewatch-account': String(user + 1), 'x-moewatch-refresh': [4, 8, 12, 16].includes(tick) ? '1' : '0' };
              const request = { headers } as IncomingMessage;
              const entries = await service.list(request, new AbortController().signal);
              assert.equal(entries.length, titles);
              assert.equal(new Set(entries.map(entry => entry.mediaId)).size, titles);
              if ([4, 8, 12, 16].includes(tick)) {
                const entry = await service.upsert(request, { mediaId: 1, status: 'CURRENT', progress: tick }, new AbortController().signal);
                assert.equal(entry.progress, tick);
                if (before) await service.list({ headers: { ...headers, 'x-moewatch-refresh': '0' } } as IncomingMessage, new AbortController().signal);
              }
            }
          }
          counts.push(calls);
        } finally { requestMock.mock.restore(); }
      }
      const [before, after] = counts;
      assert.equal(before, users * (24 * Math.ceil(titles / 50) + 4));
      assert.equal(after, users * (20 * Math.ceil(titles / 500) + 4));
      results.push({ users, titles, before, after, reduction: Math.round((1 - after / before) * 1000) / 10 });
    }
  }
  const browsingProjection = results.filter(result => result.titles === 250).map(result => ({
    users: result.users,
    before: result.before + 13 * result.users + 4,
    after: result.after + 12 * result.users + 4,
    beforePerMinute: (result.before + 13 * result.users + 4) / 60,
    afterPerMinute: (result.after + 12 * result.users + 4) / 60,
  }));
  mkdirSync('artifacts/anilist', { recursive: true });
  writeFileSync('artifacts/anilist/simulation.json', JSON.stringify({ baselineRef, liveRequests: 0, scope: 'Actual AccountService library reads and writes; frontend orchestration modeled separately; no pacing time or network latency measurement.', assumptions: { automaticReconciliations: 20, editsPerUser: 4, cacheExpiryMs: 180000, titlesPerChunk: 500, browsingProjection: 'Per user: 2 searches, 2 details, 2 favourite reads, 2 discussion pages, 1 reply page, 1 like, 2 recommendation requests; before adds 1 redundant MAL lookup. Four shared Home requests. No calendar or OAuth. No assumed cross-account recommendation cache savings.' }, results, browsingProjection }, null, 2) + '\n');
  console.table(results);
  console.log('Zero live requests. Results: artifacts/anilist/simulation.json');
} finally {
  globalThis.fetch = originalFetch;
  if (previousSessionFile === undefined) delete process.env.MOEWATCH_SESSION_FILE;
  else process.env.MOEWATCH_SESSION_FILE = previousSessionFile;
  try { unlinkSync(baselinePath); } catch {}
  rmSync(directory, { recursive: true, force: true });
}
