import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toast } from 'sonner';
import { notifyError } from './notifications';

test('error notifications preserve the message and reuse a toast for repeated failures', () => {
  const message = 'AniList rate limit reached; try again later';
  const id = notifyError(new Error(message), 'Could not save.');
  assert.equal(notifyError(new Error(message), 'Could not save.'), id);
  const matches = toast.getToasts().filter(item => item.id === id);
  assert.equal(matches.length, 1);
  assert.equal(id, 'AniList rate limit reached. Try again in a minute.');
});

test('unknown failures use the action-specific fallback', () => {
  const id = notifyError(null, 'Could not copy. Try again.');
  const item = toast.getToasts().find(item => item.id === id);
  assert.ok(item);
  assert.equal(id, 'Could not copy. Try again.');
});

test('notifications pass optional actions through to Sonner', () => {
  const action = { label: 'Retry', onClick: () => {} };
  const id = notifyError(new Error('Could not save.'), 'Save failed.', action);
  const item = toast.getToasts().find(item => item.id === id);
  assert.ok(item && 'action' in item);
  assert.equal(item.action, action);
  assert.equal(item.duration, Infinity);
});

test('rate limits discard Retry and use the minute message for codes and HTTP errors', () => {
  const retry = { label: 'Retry', onClick: () => {} };
  for (const error of [Object.assign(new Error('Busy'), { code: 'RATE_LIMITED' }), new Error('Provider HTTP 429')]) {
    const id = notifyError(error, 'Could not save.', retry);
    const item = toast.getToasts().find(item => item.id === id);
    assert.ok(item && 'action' in item);
    assert.equal(id, 'Too many requests. Try again in a minute.');
    assert.equal(item.action, undefined);
    assert.equal(item.duration, 6000);
  }
});

test('expired AniList sessions offer settings instead of Retry', () => {
  const id = notifyError(new Error('AniList session expired.'), 'Could not sync.', { label: 'Retry', onClick: () => {} });
  const item = toast.getToasts().find(item => item.id === id);
  assert.ok(item && 'action' in item && item.action && typeof item.action === 'object' && 'label' in item.action);
  assert.equal(item.action.label, 'Open settings');
  assert.equal(item.duration, Infinity);
});
