import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AniListLimiter } from '../infrastructure/anilist-limiter';

test('offline burst stays below 24 requests/minute and follows lower upstream budgets', async () => {
  let now = 0;
  const times: number[] = [];
  const limiter = new AniListLimiter(2500, () => now, async ms => { now += ms; });
  await Promise.all(Array.from({ length: 60 }, () => limiter.run(async () => {
    times.push(now);
    return new Response('', { headers: { 'X-RateLimit-Limit': '30' } });
  })));
  for (const start of times) assert.ok(times.filter(time => time >= start && time < start + 60000).length <= 24);
  assert.equal(times.at(-1), 147500);
  const slower = new AniListLimiter(2500, () => now, async ms => { now += ms; });
  const starts: number[] = [];
  for (let index = 0; index < 2; index++) await slower.run(async () => { starts.push(now); return new Response('', { headers: { 'X-RateLimit-Limit': '10' } }); });
  assert.equal(starts[1] - starts[0], 7500);
});

test('foreground requests pass queued background reads', async () => {
  let now = 0;
  const order: string[] = [];
  const limiter = new AniListLimiter(2500, () => now, async ms => { now += ms; });
  const first = limiter.run(async () => { order.push('first'); return new Response(''); });
  const background = limiter.run(async () => { order.push('background'); return new Response(''); }, true);
  const foreground = limiter.run(async () => { assert.ok(now >= 2500); order.push('foreground'); return new Response(''); });
  await Promise.all([first, background, foreground]);
  assert.deepEqual(order, ['first', 'foreground', 'background']);
});

test('a failed request is not replayed and does not stop the queue', async () => {
  let now = 0;
  let calls = 0;
  const limiter = new AniListLimiter(2500, () => now, async ms => { now += ms; });
  await assert.rejects(limiter.run(async () => { calls++; throw Error('offline'); }), /offline/);
  assert.equal((await limiter.run(async () => new Response(''))).status, 200);
  assert.equal(calls, 1);
  assert.equal(now, 2500);
});
