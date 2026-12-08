import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureResumeFrame, episodeThumbnailUrl, resumeFrame } from './episodeThumbnail';
import { defaultPreferences } from './preferences';

test('thumbnail requests preserve the same provider preferences for both views', () => {
  const url = new URL(episodeThumbnailUrl(1, 3, defaultPreferences), 'https://moewatch.test');
  assert.equal(url.pathname, '/api/v1/anime/1/episodes/3/thumbnail');
  assert.equal(url.searchParams.get('provider'), defaultPreferences.provider);
  assert.equal(url.searchParams.get('audio'), defaultPreferences.audio);
  assert.equal(url.searchParams.get('providerOrder'), defaultPreferences.providerOrder.join(','));
});

test('resume frames match progress, stay bounded, and tolerate capture/storage failure', () => {
  const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  let stored = '';
  let blocked = false;
  let seeking = false;
  let failCapture = false;
  const image = 'data:image/jpeg;base64,example';
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => stored,
    setItem: (_key: string, value: string) => { if (blocked) throw new Error('quota'); stored = value; },
  } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement: () => ({ getContext: () => ({ drawImage: () => {} }), toDataURL: () => { if (failCapture) throw new Error('tainted'); return image; } }),
  } });
  // Only the video fields consumed by the capture are needed in this local fixture.
  const video = { readyState: 2, get seeking() { return seeking; }, videoWidth: 1920, videoHeight: 1080, currentTime: 42 } as HTMLVideoElement;
  try {
    captureResumeFrame(1, 2, video);
    assert.equal(resumeFrame(1, 2, 42), image);
    assert.equal(resumeFrame(1, 3, 42), undefined);
    assert.equal(resumeFrame(1, 2, 50), undefined);
    seeking = true;
    captureResumeFrame(2, 2, video);
    assert.equal(resumeFrame(2, 2, 42), undefined);
    seeking = false;
    for (let id = 2; id <= 31; id++) captureResumeFrame(id, 2, video);
    assert.equal(JSON.parse(stored).length, 30);
    assert.equal(resumeFrame(1, 2, 42), undefined);
    blocked = true;
    assert.doesNotThrow(() => captureResumeFrame(32, 2, video));
    blocked = false;
    failCapture = true;
    assert.doesNotThrow(() => captureResumeFrame(32, 2, video));
    assert.equal(resumeFrame(32, 2, 42), undefined);
    stored = '{broken';
    assert.equal(resumeFrame(31, 2, 42), undefined);
  } finally {
    if (storageDescriptor) Object.defineProperty(globalThis, 'localStorage', storageDescriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    if (documentDescriptor) Object.defineProperty(globalThis, 'document', documentDescriptor);
    else Reflect.deleteProperty(globalThis, 'document');
  }
});
