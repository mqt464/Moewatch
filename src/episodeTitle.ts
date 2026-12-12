import { canTryEpisodeAudio, providerIds, type AvailabilityResponse } from '../shared/api';
import type { Anime } from './catalog';
import type { Preferences } from './preferences';

export function episodeTitle(anime: Anime, number: number, availability: AvailabilityResponse | null, preferences: Pick<Preferences, 'provider' | 'audio' | 'providerOrder'>): string {
  const order = preferences.provider === 'auto'
    ? [...new Set([...preferences.providerOrder, ...providerIds])]
    : [preferences.provider];
  for (const provider of order) {
    const entry = availability?.animeId === anime.id ? availability.providers.find(entry => entry.provider === provider && entry.status === 'available') : undefined;
    const title = entry?.episodes.find(episode => episode.number === number && episode.kind === 'regular' && canTryEpisodeAudio(episode, preferences.audio))?.title?.trim();
    // A provider's numbered placeholder must not hide a real metadata title.
    if (title && !/^episode\s+\d+$/i.test(title)) return title;
  }
  return anime.episodeArtwork?.find(episode => episode.number === number)?.title?.trim() || `Episode ${number}`;
}
