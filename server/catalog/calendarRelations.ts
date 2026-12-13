import { anilist } from '../infrastructure/anilist';
import { TtlCache } from '../infrastructure/cache';
import { ApiError } from '../infrastructure/errors';
import { fetchCalendar } from './calendar';
import type { AiringEntry, CalendarRequest } from '../../shared/calendar';

const relations = new Set(['PREQUEL', 'SEQUEL', 'PARENT', 'SIDE_STORY', 'SPIN_OFF', 'ALTERNATIVE', 'SUMMARY', 'COMPILATION', 'CONTAINS']);
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';
function animeId(value: unknown): number | null {
  return record(value) && value.type === 'ANIME' && value.isAdult === false && typeof value.id === 'number' && Number.isSafeInteger(value.id) && value.id > 0 ? value.id : null;
}

export function createRelatedCalendarIds() {
  const cache = new TtlCache<unknown>(2000, 30 * 60_000);
  return async function relatedCalendarIds(seeds: number[], excludedIds: number[], signal: AbortSignal): Promise<number[]> {
    const excluded = new Set(excludedIds);
    const found = new Set(seeds.filter(id => !excluded.has(id)));
    const pending = [...found];
    // Bound franchise traversal, and report the limit rather than silently dropping releases.
    while (pending.length) {
      signal.throwIfAborted();
      const ids = pending.splice(0, 50);
      const missing: number[] = [];
      const mediaNodes: unknown[] = [];
      for (const id of ids) {
        const media = cache.get(String(id));
        if (media === undefined) missing.push(id);
        else mediaNodes.push(media);
      }
      // Entity expiry owns freshness; a second full-query TTL must not extend it.
      if (missing.length) {
        const response = await anilist.request(`query CalendarRelations($ids: [Int]) {
          Page(perPage: 50) { media(id_in: $ids, type: ANIME, isAdult: false) {
            id type isAdult relations { edges { relationType node { id type isAdult } } }
          } }
        }`, { ids: missing }, { signal, ttlMs: 0 });
        if (!response.ok) throw new ApiError(response.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_ERROR', 'Related anime are unavailable.', response.status === 429 ? 429 : 502);
        const body: unknown = await response.json();
        const page = record(body) && record(body.data) && record(body.data.Page) ? body.data.Page : null;
        if (!page || !Array.isArray(page.media) || record(body) && Array.isArray(body.errors) && body.errors.length) throw new ApiError('UPSTREAM_ERROR', 'AniList returned invalid anime relations.');
        for (const media of page.media) {
          if (missing.includes(animeId(media) ?? -1) && record(media) && record(media.relations) && Array.isArray(media.relations.edges)) cache.set(String(media.id), media);
          mediaNodes.push(media);
        }
      }
      for (const media of mediaNodes) {
        if (!ids.includes(animeId(media) ?? -1)) continue;
        if (!record(media) || !record(media.relations) || !Array.isArray(media.relations.edges)) throw new ApiError('UPSTREAM_ERROR', 'AniList returned invalid anime relations.');
        for (const edge of media.relations.edges) {
          if (!record(edge) || typeof edge.relationType !== 'string' || !relations.has(edge.relationType)) continue;
          const id = animeId(edge.node);
          if (!id || found.has(id) || excluded.has(id)) continue;
          found.add(id); pending.push(id);
          if (found.size > 1000) throw new ApiError('UPSTREAM_ERROR', 'Related anime exceeded the calendar request limit.');
        }
      }
    }
    return [...found].sort((a, b) => a - b);
  };
}

export const relatedCalendarIds = createRelatedCalendarIds();

export async function fetchRelatedCalendar(input: CalendarRequest, signal: AbortSignal): Promise<AiringEntry[]> {
  const ids = await relatedCalendarIds(input.ids, input.excludedIds ?? [], signal);
  const entries = new Map<number, AiringEntry>();
  for (let offset = 0; offset < ids.length; offset += 100) {
    for (const entry of await fetchCalendar({ ...input, ids: ids.slice(offset, offset + 100) }, signal)) entries.set(entry.id, entry);
  }
  return [...entries.values()].sort((a, b) => a.airingAt - b.airingAt || a.id - b.id);
}
