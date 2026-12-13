import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TtlCache } from '../infrastructure/cache';

test('expired entries are dropped before live entries, even after a short key is renewed', t => {
  let now = 100;
  t.mock.method(Date, 'now', () => now);
  const cache = new TtlCache<number>(3, 100);
  cache.set('old', 1);
  cache.set('renew', 2, 5);
  cache.set('short', 3, 10);
  cache.set('renew', 4);
  now += 5;
  cache.set('renew', 5);
  now += 5;
  cache.set('new', 6);
  assert.equal(cache.get('old'), 1);
  assert.equal(cache.get('short'), undefined);
  cache.set('extra', 7);
  assert.equal(cache.get('renew'), undefined);
  assert.equal(cache.get('old'), 1);
});
