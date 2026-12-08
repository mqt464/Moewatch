import { anilist } from '../infrastructure/anilist';
import { ApiError } from '../infrastructure/errors';
import type { AiringEntry, CalendarRequest } from '../../shared/calendar';

export function validateCalendar(value: unknown): CalendarRequest {
  if (!value || typeof value !== 'object' || !('ids' in value) || !Array.isArray(value.ids)
    || value.ids.length > 100 || !value.ids.every((id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0 && id <= 2147483647)
    || !('start' in value) || typeof value.start !== 'number' || !Number.isSafeInteger(value.start) || value.start < 0
    || !('end' in value) || typeof value.end !== 'number' || !Number.isSafeInteger(value.end) || value.end > 2147483647
    || value.end <= value.start || value.end - value.start > 43 * 86400) {
    throw new ApiError('INVALID_REQUEST', 'Expected up to 100 anime IDs and a calendar range of at most 43 days.', 400);
  }
  if ('excludedIds' in value && (!Array.isArray(value.excludedIds) || value.excludedIds.length > 10000
    || !value.excludedIds.every((id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0 && id <= 2147483647))) {
    throw new ApiError('INVALID_REQUEST', 'Expected valid excluded anime IDs.', 400);
  }
  return { ids: [...new Set<number>(value.ids)], start: value.start, end: value.end, ...('excludedIds' in value && Array.isArray(value.excludedIds) ? { excludedIds: [...new Set<number>(value.excludedIds)] } : {}) };
}

function parseEntry(value: unknown): AiringEntry | null {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'number'
    || !('airingAt' in value) || typeof value.airingAt !== 'number' || !Number.isSafeInteger(value.airingAt)
    || !('episode' in value) || typeof value.episode !== 'number' || !Number.isSafeInteger(value.episode) || value.episode < 1
    || !('media' in value) || !value.media || typeof value.media !== 'object') return null;
  const media = value.media;
  if (!('id' in media) || typeof media.id !== 'number' || !Number.isSafeInteger(media.id)
    || !('isAdult' in media) || media.isAdult !== false || !('title' in media)
    || !media.title || typeof media.title !== 'object') return null;
  const title = 'english' in media.title && typeof media.title.english === 'string' ? media.title.english : '';
  const romaji = 'romaji' in media.title && typeof media.title.romaji === 'string' ? media.title.romaji : '';
  const cover = 'coverImage' in media && media.coverImage && typeof media.coverImage === 'object'
    && 'large' in media.coverImage && typeof media.coverImage.large === 'string' && media.coverImage.large.startsWith('https://') ? media.coverImage.large : '';
  return { id: value.id, airingAt: value.airingAt, episode: value.episode, anime: { id: media.id, title: title || romaji || 'Untitled', romaji: romaji || title || 'Untitled', cover } };
}

export async function fetchCalendar(input: CalendarRequest, signal: AbortSignal): Promise<AiringEntry[]> {
  if (!input.ids.length) return [];
  const entries = new Map<number, AiringEntry>();
  for (let page = 1; page <= 20; page++) {
    const response = await anilist.request(`query ($ids: [Int], $start: Int, $end: Int, $page: Int) {
      Page(page: $page, perPage: 50) { pageInfo { hasNextPage }
        airingSchedules(mediaId_in: $ids, airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
          id airingAt episode media { id isAdult title { english romaji } coverImage { large } }
        }
      }
    }`, { ids: input.ids, start: input.start - 1, end: input.end, page }, { signal, ttlMs: 5 * 60_000 });
    if (!response.ok) throw new ApiError(response.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_ERROR', 'AniList airing schedule is unavailable.', response.status === 429 ? 429 : 502);
    const body = await response.json();
    const data = body.data?.Page;
    if (body.errors?.length || !Array.isArray(data?.airingSchedules) || typeof data.pageInfo?.hasNextPage !== 'boolean') throw new ApiError('UPSTREAM_ERROR', 'AniList returned an invalid airing schedule.');
    for (const raw of data.airingSchedules) {
      const entry = parseEntry(raw);
      if (entry && input.ids.includes(entry.anime.id) && entry.airingAt >= input.start && entry.airingAt < input.end) entries.set(entry.id, entry);
    }
    if (!data.pageInfo.hasNextPage) return [...entries.values()].sort((a, b) => a.airingAt - b.airingAt || a.id - b.id);
  }
  throw new ApiError('UPSTREAM_ERROR', 'The airing schedule exceeded the request limit.');
}
