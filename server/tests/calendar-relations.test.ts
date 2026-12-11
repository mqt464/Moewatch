import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anilist } from '../infrastructure/anilist';
import { createRelatedCalendarIds, fetchRelatedCalendar } from '../catalog/calendarRelations';
import { validateCalendar } from '../catalog/calendar';

const media = (id: number, related: { id: number; relation?: string; type?: string; adult?: boolean }[]) => ({ id, type: 'ANIME', isAdult: false, relations: { edges: related.map(item => ({ relationType: item.relation ?? 'SEQUEL', node: { id: item.id, type: item.type ?? 'ANIME', isAdult: item.adult ?? false } })) } });

test('overlapping libraries reuse per-title relations without sharing exclusions', async t => {
  const relatedCalendarIds = createRelatedCalendarIds();
  const calls: number[][] = [];
  t.mock.method(anilist, 'request', async (_query: string, variables: { ids: number[] }) => {
    calls.push(variables.ids);
    return Response.json({ data: { Page: { media: variables.ids.map(id => media(id, id === 1 ? [{ id: 3 }] : [])) } } });
  });
  assert.deepEqual(await relatedCalendarIds([1], [3], new AbortController().signal), [1]);
  assert.deepEqual(await relatedCalendarIds([1, 2], [], new AbortController().signal), [1, 2, 3]);
  assert.deepEqual(calls, [[1], [2], [3]]);
  await relatedCalendarIds([2, 1], [], new AbortController().signal);
  assert.equal(calls.length, 3);
});

test('calendar follows new seasons and side stories recursively without cycles or excluded titles', async t => {
  const relatedCalendarIds = createRelatedCalendarIds();
  const graph = new Map([
    [1, media(1, [{ id: 2 }, { id: 3, relation: 'SIDE_STORY' }, { id: 4, type: 'MANGA', relation: 'ADAPTATION' }, { id: 5, adult: true }, { id: 6, relation: 'CHARACTER' }, { id: 7 }])],
    [2, media(2, [{ id: 1, relation: 'PREQUEL' }, { id: 8 }])],
    [3, media(3, [{ id: 1, relation: 'PARENT' }])],
    [8, media(8, [{ id: 9, relation: 'SPIN_OFF' }])],
    [9, media(9, [])],
  ]);
  const fetched: number[] = [];
  t.mock.method(anilist, 'request', async (_document: string, variables: { ids: number[] }) => {
    fetched.push(...variables.ids);
    return Response.json({ data: { Page: { media: variables.ids.map(id => graph.get(id)).filter(Boolean) } } });
  });
  assert.deepEqual(await relatedCalendarIds([1, 1], [7], new AbortController().signal), [1, 2, 3, 8, 9]);
  assert.equal(new Set(fetched).size, fetched.length);
  assert.equal(fetched.includes(7), false);
});

test('related releases use the existing date-filtered schedule and preserve deduplication', async t => {
  t.mock.method(anilist, 'request', async (document: string, variables: { ids: number[] }) => {
    if (document.includes('CalendarRelations')) return Response.json({ data: { Page: { media: variables.ids.map(id => media(id, id === 1 ? [{ id: 2 }] : [])) } } });
    assert.deepEqual(variables.ids, [1, 2]);
    const entry = { id: 99, airingAt: 150, episode: 1, media: { id: 2, isAdult: false, title: { english: 'New season', romaji: 'New season' }, coverImage: { large: '' } } };
    return Response.json({ data: { Page: { pageInfo: { hasNextPage: false }, airingSchedules: [entry, entry] } } });
  });
  const result = await fetchRelatedCalendar({ ids: [1], start: 100, end: 200 }, new AbortController().signal);
  assert.deepEqual(result.map(entry => entry.anime.id), [2]);
});

test('relation failures are reported and exclusions are validated', async t => {
  const relatedCalendarIds = createRelatedCalendarIds();
  for (const excludedIds of [null, ['1'], [-1], [2147483648], Array(10001).fill(1)]) {
    assert.throws(() => validateCalendar({ ids: [1], start: 100, end: 200, excludedIds }), /excluded anime IDs/);
  }
  assert.deepEqual(validateCalendar({ ids: [1], start: 100, end: 200, excludedIds: [2, 2] }).excludedIds, [2]);
  t.mock.method(anilist, 'request', async () => Response.json({ errors: [{ message: 'Unavailable' }] }, { status: 429 }));
  await assert.rejects(relatedCalendarIds([1], [], new AbortController().signal), /unavailable/);
});
