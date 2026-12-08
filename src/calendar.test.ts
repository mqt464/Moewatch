import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarIds, calendarExcludedIds, calendarMonth, sameDay } from './calendar';
import { curated } from './catalog';

test('calendar seeds planning and completed titles and sends exclusions independently', () => {
  const base = curated[0];
  const saved = [
    { ...base, id: 1, related: [{ id: 4, title: 'Sequel', cover: '', relation: 'SEQUEL' }, { id: 5, title: 'Side story', cover: '', relation: 'SIDE_STORY' }] },
    { ...base, id: 2, related: [{ id: 6, title: 'Sequel', cover: '', relation: 'SEQUEL' }] },
    { ...base, id: 3, related: [] },
    { ...base, id: 6, related: [] },
  ];
  const library = { saved, progress: [], statuses: { 1: 'COMPLETED', 2: 'PLANNING', 3: 'CURRENT', 6: 'DROPPED' } } satisfies import('./library').Library;
  assert.deepEqual(calendarIds(library), [1, 2]);
  assert.deepEqual(calendarExcludedIds(library), [3, 6]);
  assert.deepEqual(calendarIds({ saved: [saved[2]], progress: [] }), [3]);
  assert.deepEqual(calendarIds({ saved: [], progress: [] }), []);
});

test('calendar months include complete Monday to Sunday rows across year boundaries', () => {
  const week = calendarMonth(new Date(2027, 0, 3, 23));
  assert.equal(week.length, 35);
  assert.equal(week[0].getDay(), 1);
  assert.ok(sameDay(week[0], new Date(2026, 11, 28)));
  assert.ok(sameDay(week[34], new Date(2027, 0, 31)));
  assert.ok(week.every(day => day.getHours() === 0));
  assert.equal(sameDay(new Date(2026, 0, 1), new Date(2027, 0, 1)), false);
});

test('month grids cover February and six-row months with consecutive local dates', () => {
  for (let month = 0; month < 12; month++) {
    const days = calendarMonth(new Date(2027, month, 15));
    assert.ok([28, 35, 42].includes(days.length));
    assert.equal(days[0].getDay(), 1);
    assert.equal(days[days.length - 1].getDay(), 0);
    assert.equal(days.filter(day => day.getMonth() === month).length, new Date(2027, month + 1, 0).getDate());
  }
});
