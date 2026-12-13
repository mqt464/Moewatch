import { useEffect, useState } from 'react';
import { fetchAvailability } from '../api';
import type { AudioPreference, AvailabilityResponse, ProviderAvailability, ProviderPreference } from '../../shared/api';
import { canTryEpisodeAudio, providerIds } from '../../shared/api';

export function availableEpisodes(availability: AvailabilityResponse | null, audio: AudioPreference, provider: ProviderPreference = 'auto', fallback = false): number[] {
  return [...new Set((availability?.providers ?? []).filter(entry => entry.status === 'available' && (provider === 'auto' || entry.provider === provider)).flatMap(entry => entry.episodes.filter(episode => episode.kind === 'regular' && (canTryEpisodeAudio(episode, audio) || fallback && canTryEpisodeAudio(episode, audio === 'sub' ? 'dub' : 'sub'))).map(episode => episode.number)))].sort((first, second) => first - second);
}

function offersEpisode(entry: ProviderAvailability, episode: number, audio: AudioPreference) {
  return entry.status === 'available' && entry.episodes.some(item =>
    item.number === episode && item.kind === 'regular' && canTryEpisodeAudio(item, audio));
}

export function playbackAudio(availability: AvailabilityResponse | null, episode: number, preferred: AudioPreference, provider: ProviderPreference): AudioPreference {
  const entries = (availability?.providers ?? []).filter(entry => provider === 'auto' || entry.provider === provider);
  // Wait for all candidates so a fast sub result cannot override a pending dub result.
  if (!entries.length || provider === 'auto' && entries.length < providerIds.length) return preferred;
  const other = preferred === 'sub' ? 'dub' : 'sub';
  if (entries.some(entry => offersEpisode(entry, episode, preferred))) return preferred;
  return entries.some(entry => offersEpisode(entry, episode, other)) ? other : preferred;
}

export function useAvailability(animeId: number, enabled = true) {
  const [result, setResult] = useState<{ animeId: number; data: AvailabilityResponse | null; loading: boolean; error: string }>({ animeId, data: null, loading: true, error: '' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setResult({ animeId, data: null, loading: true, error: '' });
    let pending = providerIds.length;
    for (const provider of providerIds) {
      fetchAvailability(animeId, controller.signal, provider).then(data => {
        if (!controller.signal.aborted) setResult(previous => ({ ...previous, data: { animeId, providers: [...(previous.data?.providers ?? []), data.providers.find(entry => entry.provider === provider) ?? { provider, status: 'error', episodes: [] }] } }));
      }).catch(() => {
        if (!controller.signal.aborted) setResult(previous => ({ ...previous, data: { animeId, providers: [...(previous.data?.providers ?? []), { provider, status: 'error', episodes: [] }] } }));
      }).finally(() => {
        pending -= 1;
        if (!controller.signal.aborted && pending === 0) setResult(previous => ({ ...previous, loading: false }));
      });
    }
    return () => controller.abort();
  }, [animeId, revision, enabled]);
  return { ...(!enabled ? { data: null, loading: false, error: '' } : result.animeId === animeId ? result : { data: null, loading: true, error: '' }), retry: () => setRevision(value => value + 1) };
}

export function providerUnavailable(availability: AvailabilityResponse | null, episode: number, audio: AudioPreference, provider: ProviderPreference): boolean {
  const entries = (availability?.providers ?? []).filter(entry => provider === 'auto' || entry.provider === provider);
  if (!entries.length || provider === 'auto' && entries.length < providerIds.length) return false;
  return entries.every(entry => entry.status === 'not-found' || entry.status === 'available' && !offersEpisode(entry, episode, audio));
}
