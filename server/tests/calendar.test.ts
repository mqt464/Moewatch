import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchCalendar, validateCalendar } from '../catalog/calendar';
import { anilist } from '../infrastructure/anilist';

test('calendar validates IDs and bounds without silently truncating lists', () => {
  assert.deepEqual(validateCalendar({ ids: [1, 1, 2], start: 100, end: 200 }), { ids: [1, 2], start: 100, end: 200 });
  for (const value of [null, {}, { ids: ['1'], start: 100, end: 200 }, { ids: [-1], start: 100, end: 200 }, { ids: [1], start: 200, end: 100 }, { ids: [1], start: 0, end: 44 * 86400 }, { ids: Array(101).fill(1), start: 100, end: 200 }]) {
    assert.throws(() => validateCalendar(value), /Expected up to 100/);
  }
});

test('calendar paginates, deduplicates, excludes adult and unrelated media, and keeps start inclusive', async t => {
  const calls: Record<string, unknown>[] = [];
  const entry = (id: number, mediaId: number, airingAt: number, isAdult = false) => ({ id, airingAt, episode: 1, media: { id: mediaId, isAdult, title: { english: 'Example', romaji: 'Example' }, coverImage: { large: 'https://example.org/cover.jpg' } } });
  t.mock.method(anilist, 'request', async (_query: string, variables: Record<string, unknown>) => {
    calls.push(variables);
    return Response.json({ data: { Page: { pageInfo: { hasNextPage: variables.page === 1 }, airingSchedules: variables.page === 1
      ? [entry(1, 10, 100), entry(2, 11, 120), entry(3, 10, 130, true), entry(4, 10, 200)]
      : [entry(1, 10, 100), entry(5, 10, 150)] } } });
  });
  const result = await fetchCalendar({ ids: [10], start: 100, end: 200 }, new AbortController().signal);
  assert.deepEqual(result.map(entry => entry.id), [1, 5]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].start, 99);
});

test('calendar reports upstream failures rather than an empty schedule', async t => {
  t.mock.method(anilist, 'request', async () => Response.json({ errors: [{ message: 'Unavailable' }] }, { status: 429 }));
  await assert.rejects(fetchCalendar({ ids: [1], start: 100, end: 200 }, new AbortController().signal), /unavailable/);
});
