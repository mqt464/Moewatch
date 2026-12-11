import { sharedKey } from '../shared/storage';
import { preferencesKey, readPreferences } from './preferences';

// Audio belongs to the device, even when the rest of its settings are shared.
function sharedValue(key: string, value: string) {
 if (key !== preferencesKey) return value;
 const { volume: _volume, muted: _muted, ...settings } = JSON.parse(value);
 return JSON.stringify(settings);
}
function deviceValue(key: string, value: string) {
 if (key !== preferencesKey) return value;
 const { volume, muted } = readPreferences(localStorage.getItem(key));
 return JSON.stringify({ ...JSON.parse(sharedValue(key, value)), volume, muted });
}
export async function connectSharedStorage() {
 const response = await fetch('/api/v1/shared-storage', { signal: AbortSignal.timeout(3000) });
 if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;
 const initial: Record<string, string> = await response.json();
 let etag = response.headers.get('etag');
 let snapshot = initial;
 const original = Storage.prototype.setItem;
 let queue: Promise<void> | undefined;
 const pending = new Map<string, string>();
 const flush = () => {
  if (queue) return queue;
  queue = Promise.resolve().then(async () => {
   while (pending.size) {
    const next = pending.entries().next();
    if (next.done) break;
    const [key, value] = next.value;
    const response = await fetch('/api/v1/shared-storage', { method: 'PUT', signal: AbortSignal.timeout(3000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value }) });
    if (!response.ok) throw new Error('Shared data could not be saved');
    if (pending.get(key) === value) pending.delete(key);
   }
  }).catch(() => { /* Retry unsaved changes when the host reconnects. */ }).finally(() => { queue = undefined; });
  return queue;
 };
 const put = (key: string, value: string) => {
  pending.set(key, sharedValue(key, value));
  void flush();
 };
 for (const [key, value] of Object.entries(initial)) if (sharedKey(key)) original.call(localStorage, key, deviceValue(key, value));
 // Import existing desktop data once, without replacing the host with a new device's data.
 if (location.hostname === '127.0.0.1') for (const key of Object.keys(localStorage)) if (sharedKey(key) && !(key in initial)) put(key, localStorage.getItem(key)!);
 Storage.prototype.setItem = function(key, value) { const previous = this.getItem(key); original.call(this, key, value); if (this === localStorage && sharedKey(key) && (previous === null || sharedValue(key, previous) !== sharedValue(key, value))) put(key, value); };
 let polling = false;
 window.setInterval(async () => {
  if (polling) return;
  polling = true;
  try {
   await queue;
   if (pending.size) { await flush(); return; }
   const response = await fetch('/api/v1/shared-storage', { signal: AbortSignal.timeout(3000), headers: etag ? { 'If-None-Match': etag } : {} });
   if (response.status !== 304 && !response.ok) return;
   const values: Record<string, string> = response.status === 304 ? snapshot : await response.json();
   snapshot = values;
   if (response.status !== 304) etag = pending.size ? null : response.headers.get('etag');
   for (const [key, value] of Object.entries(values)) if (sharedKey(key) && !pending.has(key)) {
    const newValue = deviceValue(key, value);
    const oldValue = localStorage.getItem(key);
    if (oldValue === newValue) continue;
    original.call(localStorage, key, newValue);
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue, storageArea: localStorage }));
   }
  } catch { /* Keep offline playback usable when the host disconnects. */ }
  finally { polling = false; }
 }, 3000);
}

