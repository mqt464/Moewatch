import assert from 'node:assert/strict';
import { test } from 'node:test';
import { episodeTitle } from './episodeTitle';
import { normalizeAnime } from './catalog';
import { defaultPreferences } from './preferences';
import type { AvailabilityResponse } from '../shared/api';

const anime = normalizeAnime({ id: 1, streamingEpisodes: [{ title: 'Episode 1 - AniList title' }] });
const availability: AvailabilityResponse = { animeId: 1, providers: [
  { provider: 'anikoto', status: 'available', episodes: [{ id: 'a', number: 1, kind: 'regular', audio: ['sub'], title: 'Anikoto title' }] },
  { provider: 'reanime', status: 'available', episodes: [{ id: 'r', number: 1, kind: 'regular', audio: ['sub'], title: 'Reanime title' }] },
] };

test('titles follow thumbnail provider preferences rather than response arrival order', () => {
  assert.equal(episodeTitle(anime, 1, availability, defaultPreferences), 'Reanime title');
  assert.equal(episodeTitle(anime, 1, availability, { ...defaultPreferences, providerOrder: ['anikoto', 'reanime'] }), 'Anikoto title');
  assert.equal(episodeTitle(anime, 1, availability, { ...defaultPreferences, provider: 'anikoto' }), 'Anikoto title');
});

test('missing, incompatible, special and placeholder provider titles fall back to metadata', () => {
  assert.equal(episodeTitle(anime, 1, null, defaultPreferences), 'AniList title');
  assert.equal(episodeTitle(anime, 1, availability, { ...defaultPreferences, audio: 'dub' }), 'AniList title');
  assert.equal(episodeTitle(anime, 1, availability, { ...defaultPreferences, provider: 'miruro' }), 'AniList title');
  for (const episode of [
    { id: 'x', number: 1, kind: 'special', audio: ['sub'], title: 'Special' },
    { id: 'x', number: 1, kind: 'regular', audio: ['sub'], title: '  ' },
    { id: 'x', number: 1, kind: 'regular', audio: ['sub'], title: 'Episode 1' },
  ] satisfies AvailabilityResponse['providers'][number]['episodes']) {
    const data: AvailabilityResponse = { animeId: 1, providers: [{ provider: 'reanime', status: 'available', episodes: [episode] }] };
    assert.equal(episodeTitle(anime, 1, data, defaultPreferences), 'AniList title');
  }
  assert.equal(episodeTitle(anime, 1, { ...availability, animeId: 2 }, defaultPreferences), 'AniList title');
  assert.equal(episodeTitle(anime, 2, availability, defaultPreferences), 'Episode 2');
});
