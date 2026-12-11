import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// Run with node --expose-gc --import tsx scripts/shared-storage-benchmark.mts [module]
class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}
const storage = new MemoryStorage();
let poll: () => Promise<void> = async () => {};
let release = () => {};
let uploads = 0;
let latest = '';
const key = 'moewatch-library-v1';
Object.assign(globalThis, {
  Storage: MemoryStorage, localStorage: storage, location: { hostname: 'device.local' },
  window: { setInterval(callback: typeof poll) { poll = callback; }, dispatchEvent() {} },
  fetch: async (_url: unknown, options?: RequestInit) => {
    if (options?.method === 'PUT') {
      uploads++;
      latest = JSON.parse(String(options.body)).value;
      if (uploads === 1) await new Promise<void>(done => { release = done; });
    }
    return Response.json({});
  },
});
const { connectSharedStorage } = await import(pathToFileURL(resolve(process.argv[2] ?? 'src/sharedStorage.ts')).href);
await connectSharedStorage();
storage.setItem(key, JSON.stringify({ progress: 0 }));
await new Promise(done => setImmediate(done));
global.gc?.();
const start = process.memoryUsage();
const began = performance.now();
for (let i = 1; i <= 1000; i++) storage.setItem(key, JSON.stringify({ progress: i, entries: 'x'.repeat(100000) }));
global.gc?.();
const queued = process.memoryUsage();
release();
await poll();
assert.equal(JSON.parse(latest).progress, 1000);
const result = { updates: 1000, uploads, retainedHeapBytes: queued.heapUsed - start.heapUsed, elapsedMs: performance.now() - began };
console.log(JSON.stringify(result));
if (!process.argv[2]) assert.ok(uploads <= 2, 'intermediate snapshots must not accumulate');
