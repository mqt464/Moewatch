import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

assert.equal(typeof globalThis.gc, 'function', 'Run node --expose-gc --import tsx');
const modulePath = resolve(process.argv[2] || 'server/infrastructure/anilist.ts');
const sourceSha256 = createHash('sha256').update(await readFile(modulePath)).digest('hex');
const { AniListClient } = await import(pathToFileURL(modulePath).href);
const reads = Number(process.env.READS || 2000);
const payload = JSON.stringify({ data: { text: 'x'.repeat(256 * 1024) } });
let calls = 0;
globalThis.fetch = async () => { calls++; return new Response(payload, { headers: { 'Content-Type': 'application/json' } }); };
const client = new AniListClient();
const signal = new AbortController().signal;
await (await client.request('query { Media { id } }', {}, { signal })).text();
globalThis.gc();
const before = process.memoryUsage();
const start = performance.now();
for (let i = 0; i < reads; i++) {
  const response = await client.request('query { Media { id } }', {}, { signal });
  assert.equal((await response.text()).length, payload.length);
}
const elapsedMs = performance.now() - start;
await new Promise(resolve => setTimeout(resolve, 100));
globalThis.gc();
assert.equal(calls, 1);
const after = process.memoryUsage();
const result = { node: process.version, modulePath, sourceSha256, reads, payloadBytes: Buffer.byteLength(payload), upstreamCalls: calls, elapsedMs, before, after, retainedHeapBytes: after.heapUsed - before.heapUsed };
console.log(JSON.stringify(result, null, 2));
if (process.argv[3]) await writeFile(process.argv[3], JSON.stringify(result, null, 2) + '\n');
