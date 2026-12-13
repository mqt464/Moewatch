import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyLibrary, readLibrary, toggleSaved, recordProgress, episodeNumber, libraryStatus, setLibraryStatus, recommendationSeeds } from './library';
import type { Anime } from './catalog';
import { curated } from './catalog';

const anime: Anime = { ...curated[0], id: 1, title: 'Example' };
test('recommendations prefer saved titles, skip saved drops and stop at ten unique IDs', () => {
  const titles = Array.from({ length: 12 }, (_, i) => ({ ...anime, id: i + 1 }));
  const progress = titles.map(anime => ({ anime, episode: 1, time: 1, duration: 2, updated: 1 }));
  const saved = [titles[2], titles[0], titles[1]];
  assert.deepEqual(recommendationSeeds({ saved, progress, statuses: {
    3: 'CURRENT', 1: 'COMPLETED', 2: 'DROPPED', 4: 'DROPPED',
  } }), [3, 1, 4, 5, 6, 7, 8, 9, 10, 11]);
});
test('invalid or corrupt storage recovers safely', () => {
  assert.deepEqual(readLibrary('{broken'), emptyLibrary);
  assert.deepEqual(readLibrary('{"saved":[null],"progress":[null]}'), emptyLibrary);
  assert.deepEqual(readLibrary('{"saved":[{"id":1,"title":"Broken","cover":"x"}],"progress":[]}'), emptyLibrary);
  assert.equal(readLibrary(JSON.stringify({ saved: [anime], progress: [] })).saved.length, 1);
});
test('saved titles toggle without duplicates', () => {
  const saved = toggleSaved(emptyLibrary, anime);
  assert.equal(saved.saved.length, 1);
  assert.equal(toggleSaved(saved, anime).saved.length, 0);
});
test('progress replaces existing series and rejects invalid duration', () => {
  const progress = { anime, episode: 1, time: 10, duration: 100, updated: 1 };
  const library = recordProgress(emptyLibrary, progress);
  assert.equal(recordProgress(library, { ...progress, episode: 2 }).progress.length, 1);
  assert.equal(recordProgress(library, { ...progress, duration: Infinity }), library);
});
test('episode route stays within known bounds', () => {
  assert.equal(episodeNumber('-2', 12), 1);
  assert.equal(episodeNumber('999', 12), 12);
  assert.equal(episodeNumber('no', null), 1);
  assert.equal(episodeNumber('9', null), 9);
  assert.equal(episodeNumber('999999999999', null), 1);
});

test('watching adds guest titles and moves planning titles into watching only after playback', () => {
  const progress = { anime, episode: 1, time: 10, duration: 100, updated: 1 };
  assert.equal(libraryStatus(recordProgress(emptyLibrary, { ...progress, time: 0 }), anime), null);
  const watching = recordProgress(emptyLibrary, progress);
  assert.equal(libraryStatus(watching, anime), 'CURRENT');
  assert.equal(libraryStatus(recordProgress(toggleSaved(emptyLibrary, anime), progress), anime), 'CURRENT');
  assert.equal(recordProgress(watching, progress).saved.length, 1);
  for (const status of ['COMPLETED', 'REPEATING'] as const) {
    assert.equal(libraryStatus(recordProgress(setLibraryStatus(watching, anime, status), progress), anime), status);
  }
  const finished = recordProgress(watching, { ...progress, anime: { ...anime, episodes: 12 }, episode: 12, time: 96 });
  assert.equal(libraryStatus(finished, anime), 'COMPLETED');
});
