import test from 'node:test';
import assert from 'node:assert/strict';
import { connectSharedStorage } from './sharedStorage';
import { preferencesKey } from './preferences';

test('shared settings preserve device audio on startup and polling and exclude it from uploads', async () => {
 class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
 }
 const storage = new MemoryStorage();
 storage.setItem(preferencesKey, JSON.stringify({ volume: 0.25, muted: true }));
 let remote = JSON.stringify({ volume: 0.9, muted: false, showYears: true });
 const uploads: { key: string; value: string }[] = [];
 let poll: (() => Promise<void>) | undefined;
 const mocks = test.mock;
 const originals = new Map<string, PropertyDescriptor | undefined>();
 function replace(key: string, value: unknown) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
 }
 replace('Storage', MemoryStorage);
 replace('localStorage', storage);
 replace('location', { hostname: 'device.local' });
 replace('window', {
  setInterval(callback: () => Promise<void>) { poll = callback; },
  dispatchEvent() {},
 });
 mocks.method(globalThis, 'fetch', async (_url: string | URL | Request, options?: RequestInit) => {
  if (options?.method === 'PUT') uploads.push(JSON.parse(String(options.body)));
  return new Response(JSON.stringify({ [preferencesKey]: remote }), { headers: { 'Content-Type': 'application/json' } });
 });
 try {
  await connectSharedStorage();
  assert.deepEqual(JSON.parse(storage.getItem(preferencesKey)!), { volume: 0.25, muted: true, showYears: true });
  remote = JSON.stringify({ volume: 0.8, muted: false, showYears: false });
  await poll!();
  assert.deepEqual(JSON.parse(storage.getItem(preferencesKey)!), { volume: 0.25, muted: true, showYears: false });
  storage.setItem(preferencesKey, JSON.stringify({ volume: 0.5, muted: false, showYears: false }));
  await poll!();
  assert.equal(uploads.length, 0, 'audio-only changes must stay local');
  storage.setItem(preferencesKey, JSON.stringify({ volume: 0.5, muted: false, showYears: true }));
  await poll!();
  assert.deepEqual(uploads.map(item => JSON.parse(item.value)), [{ showYears: true }]);
  storage.values.clear();
  await poll!();
  assert.deepEqual(JSON.parse(storage.getItem(preferencesKey)!), { showYears: false, volume: 1, muted: false }, 'a new device uses its own audio defaults');
 } finally { mocks.restoreAll(); for (const [key, descriptor] of originals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else Reflect.deleteProperty(globalThis, key); } }
});



