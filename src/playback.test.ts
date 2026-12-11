import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableEpisodes, playbackAudio, providerUnavailable } from './playback/availability';
import { canResume } from './playback/watchSession';
import type { AvailabilityResponse } from '../shared/api';
import { providerIds } from '../shared/api';

test('episode availability respects audio, provider, gaps and special episodes', () => {
  const response: AvailabilityResponse = { animeId: 1, providers: [
    { provider: 'anikoto', status: 'available', episodes: [
      { id: 'a', number: 1, kind: 'regular', audio: ['sub', 'dub'] },
      { id: 'b', number: 3, kind: 'regular', audio: ['sub'] },
      { id: 'special', number: 2, kind: 'special', audio: ['sub'] },
    ] },
    { provider: 'miruro', status: 'available', episodes: [{ id: 'c', number: 1, kind: 'regular', audio: ['sub'] }, { id: 'd', number: 2, kind: 'regular', audio: ['dub'] }] },
    { provider: 'reanime', status: 'error', episodes: [] },
  ] };
  assert.deepEqual(availableEpisodes(response, 'sub'), [1, 3]);
  assert.deepEqual(availableEpisodes(response, 'dub'), [1, 2]);
  assert.deepEqual(availableEpisodes(response, 'dub', 'anikoto'), [1]);
  assert.deepEqual(availableEpisodes(null, 'sub'), []);
});

test('resume requires compatible runtimes and unfinished valid progress', () => {
  assert.equal(canResume(30, 1440, 1441), true);
  assert.equal(canResume(30, 1440, 1200), false);
  assert.equal(canResume(1430, 1440, 1440), false);
  assert.equal(canResume(0, 1440, 1440), false);
  assert.equal(canResume(30, 1440, Infinity), false);
});

test('unknown catalogue audio remains selectable until the server list verifies it', () => {
  const response: AvailabilityResponse = { animeId: 1, providers: [{ provider: 'miruro', status: 'available', episodes: [
    { id: 'unknown', number: 1, kind: 'regular', audio: [], audioStatus: 'unknown' },
    { id: 'absent', number: 2, kind: 'regular', audio: [] },
    { id: 'known', number: 3, kind: 'regular', audio: ['sub'] },
  ] }] };
  assert.deepEqual(availableEpisodes(response, 'dub', 'miruro'), [1]);
  assert.deepEqual(availableEpisodes(response, 'sub', 'miruro'), [1, 3]);
});

test('only confirmed episode or audio absence disables a provider', () => {
  assert.equal(providerUnavailable(null, 1, 'dub', 'miruro'), false);
  for (const status of ['error', 'ambiguous'] as const) {
    assert.equal(providerUnavailable({ animeId: 1, providers: [{ provider: 'miruro', status, episodes: [] }] }, 1, 'dub', 'miruro'), false);
  }
  const data: AvailabilityResponse = { animeId: 1, providers: [{ provider: 'miruro', status: 'available', episodes: [{ id: 'one', number: 1, kind: 'regular', audio: [], audioStatus: 'unknown' }] }] };
  assert.equal(providerUnavailable(data, 1, 'dub', 'miruro'), false);
  assert.equal(providerUnavailable(data, 2, 'dub', 'miruro'), true);
  assert.equal(providerUnavailable(data, 2, 'dub', 'auto'), false);
});

test('audio falls back per episode without changing the preferred language', () => {
  const response: AvailabilityResponse = { animeId: 1, providers: [{ provider: 'reanime', status: 'available', episodes: [
    { id: 'sub', number: 1, kind: 'regular', audio: ['sub'] },
    { id: 'dub', number: 2, kind: 'regular', audio: ['dub'] },
    { id: 'both', number: 3, kind: 'regular', audio: ['sub', 'dub'] },
    { id: 'unknown', number: 4, kind: 'regular', audio: [], audioStatus: 'unknown' },
  ] }] };
  assert.equal(playbackAudio(response, 1, 'dub', 'reanime'), 'sub');
  assert.equal(playbackAudio(response, 2, 'sub', 'reanime'), 'dub');
  assert.equal(playbackAudio(response, 3, 'dub', 'reanime'), 'dub');
  assert.equal(playbackAudio(response, 4, 'dub', 'reanime'), 'dub');
  assert.equal(playbackAudio(null, 1, 'dub', 'auto'), 'dub');
  assert.equal(playbackAudio(response, 1, 'dub', 'auto'), 'dub');
  assert.deepEqual(availableEpisodes(response, 'dub', 'reanime', true), [1, 2, 3, 4]);
  const complete: AvailabilityResponse = { ...response, providers: [...response.providers, ...providerIds.filter(provider => provider !== 'reanime').map(provider => ({ provider, status: 'not-found' as const, episodes: [] }))] };
  assert.equal(playbackAudio(complete, 1, 'dub', 'auto'), 'sub');
  assert.equal(playbackAudio(complete, 3, 'dub', 'auto'), 'dub');
  complete.providers[1] = { provider: 'anikoto', status: 'available', episodes: [{ id: 'dub', number: 1, kind: 'regular', audio: ['dub'] }] };
  assert.equal(playbackAudio(complete, 1, 'dub', 'auto'), 'dub');
});
