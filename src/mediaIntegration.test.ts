import { test } from 'node:test';
import assert from 'node:assert/strict';
import { observeMediaPlayback } from './playback/mediaIntegration';
import { defaultPreferences, readPreferences } from './preferences';

test('other-media preference is opt-in and persists only booleans', () => {
  assert.equal(defaultPreferences.pauseOtherMedia, false);
  for (const raw of [null, '{}', '{"pauseOtherMedia":"true"}', '{"pauseOtherMedia":1}']) {
    assert.equal(readPreferences(raw).pauseOtherMedia, false);
  }
  assert.equal(readPreferences('{"pauseOtherMedia":true}').pauseOtherMedia, true);
  assert.equal(readPreferences('{"pauseOtherMedia":false}').pauseOtherMedia, false);
});

test('playback integration ignores buffering and seeking, restores on stop and cleanup', () => {
  const page = new EventTarget();
  Object.defineProperty(globalThis, 'window', { value: page, configurable: true });
  const video = Object.assign(new EventTarget(), { paused: true, readyState: 0 });
  const calls: boolean[] = [];
  const dispose = observeMediaPlayback(video, playing => calls.push(playing));
  try {
    video.dispatchEvent(new Event('play'));
    assert.deepEqual(calls, []);
    video.dispatchEvent(new Event('playing'));
    for (const event of ['waiting', 'seeking', 'seeked', 'stalled']) video.dispatchEvent(new Event(event));
    assert.deepEqual(calls, [true]);
    video.dispatchEvent(new Event('pause'));
    video.dispatchEvent(new Event('playing'));
    video.dispatchEvent(new Event('ended'));
    video.dispatchEvent(new Event('error'));
    page.dispatchEvent(new Event('pagehide'));
    assert.deepEqual(calls, [true, false, true, false, false, false]);
  } finally { dispose(); }
  assert.equal(calls.at(-1), false);
  const count = calls.length;
  video.dispatchEvent(new Event('playing'));
  page.dispatchEvent(new Event('pagehide'));
  assert.equal(calls.length, count);
});
