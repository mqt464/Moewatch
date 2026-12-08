import type { ProviderEpisode, ResolvedPlayback } from '../../shared/api';
import { ApiError } from '../infrastructure/errors';
import { idDecode, idEncode, matching, origin, record, request } from './common';
import { audioLanguages, htmlAttribute, trustedMedia } from './direct-hls';
import type { AnimeProvider } from './types';

const provider = 'anizone';
const base = origin(process.env.MOEWATCH_ANIZONE_ORIGIN || 'https://anizone.to', provider);
const hosts = ['seiryuu.vid-cdn.xyz'];
const fail = () => new ApiError('UPSTREAM_ERROR', 'Invalid AniZone response', 502, provider);
const invalid = () => new ApiError('INVALID_REQUEST', 'Invalid AniZone ID', 400, provider);
function slug(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z0-9-]{1,80}$/.test(value)) throw invalid();
  return value;
}

// Laravel serializes JSON inside a single-quoted JavaScript string. Decode only string escapes, never expressions.
export function parseAnizoneJson(html: string, marker: string): unknown {
  const start = html.indexOf(marker);
  const raw = start < 0 ? undefined : html.slice(start + marker.length).match(/^'((?:\\.|[^'\\])*)'\)/)?.[1];
  if (raw === undefined) throw fail();
  try {
    const text = raw.replace(/\\(?:u([\da-f]{4})|x([\da-f]{2})|([\\/'"bfnrt]))/gi, (_all, unicode: string | undefined, hex: string | undefined, char: string | undefined) => {
      if (unicode || hex) return String.fromCharCode(parseInt(unicode || hex || '', 16));
      const escapes: Record<string, string> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
      return char ? escapes[char] ?? char : '';
    });
    return JSON.parse(text);
  } catch { throw fail(); }
}
async function page(path: string, signal: AbortSignal) { return (await request(base + path, provider, signal)).text(); }
async function episodeRows(title: string, signal: AbortSignal): Promise<unknown[]> {
  const response = await request(`${base}/anime/${title}`, provider, signal);
  const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const html = await response.text();
  const rows = parseAnizoneJson(html, 'items: JSON.parse(');
  if (!Array.isArray(rows)) throw fail();
  let cursor: unknown = html.match(/nextCursor: '([^']+)'/)?.[1];
  let more = /hasMore: true/.test(html);
  const token = html.match(/name="csrf-token" content="([^"]+)"/)?.[1];
  let snapshot = [...html.matchAll(/wire:snapshot="([^"]+)"/g)].map(match => htmlAttribute(match[1])).find(value => {
    try { return record(record(JSON.parse(value))?.memo)?.name === 'pages.anime-detail'; } catch { return false; }
  });
  const seen = new Set<string>();
  while (more) {
    if (!token || !snapshot || typeof cursor !== 'string' || cursor.length > 2048 || seen.has(cursor) || seen.size >= 200) throw fail();
    seen.add(cursor);
    const next = await request(`${base}/livewire/update`, provider, signal, `${base}/anime/${title}`, { 'Content-Type': 'application/json', 'X-Livewire': '', Cookie: cookie }, JSON.stringify({ _token: token, components: [{ snapshot, updates: {}, calls: [{ path: '', method: 'loadPage', params: [cursor] }] }] }));
    const data = record(await next.json());
    const component = Array.isArray(data?.components) && data.components.length === 1 ? record(data.components[0]) : undefined;
    const effects = record(component?.effects);
    const event = Array.isArray(effects?.dispatches) ? effects.dispatches.map(record).find(value => value?.name === 'items-loaded') : undefined;
    const payload = record(event?.params);
    if (!component || typeof component.snapshot !== 'string' || !payload || !Array.isArray(payload.items) || typeof payload.hasMore !== 'boolean' || rows.length + payload.items.length > 10000) throw fail();
    rows.push(...payload.items);
    snapshot = component.snapshot; cursor = payload.nextCursor; more = payload.hasMore;
  }
  return rows;
}
function episode(value: string) {
  const data = record(idDecode<unknown>(value, provider));
  if (!data || typeof data.number !== 'number' || !Number.isInteger(data.number) || data.number < 1 || data.number > 10000) throw invalid();
  return { title: slug(data.title), slug: slug(data.slug), number: data.number };
}
async function playback(value: string, signal: AbortSignal) {
  const ep = episode(value);
  const data = record(parseAnizoneJson(await page(`/anime/${ep.title}/${ep.slug}`, signal), 'vidstackPlayer(JSON.parse('));
  if (!data || !Array.isArray(data.subtitles)) throw fail();
  const url = trustedMedia(data.src, hosts, provider);
  const audio = await audioLanguages(url, provider, signal);
  const subtitles: ResolvedPlayback['subtitles'] = data.subtitles.flatMap(item => {
    const track = record(item);
    if (!track || !['ass', 'vtt', 'srt'].includes(String(track.format)) || typeof track.language !== 'string' || typeof track.title !== 'string') throw fail();
    const format = track.format;
    if (format !== 'ass' && format !== 'vtt' && format !== 'srt') throw fail();
    return [{ url: trustedMedia(track.file, hosts, provider), format, language: track.language, label: track.title }];
  });
  return { url, audio, subtitles };
}
export const anizone: AnimeProvider = {
  id: provider, name: 'AniZone', configured: true, website: base,
  async search(query, signal) {
    if (!query.trim() || query.length > 200) throw invalid();
    const data = parseAnizoneJson(await page(`/anime?${new URLSearchParams({ search: query.trim() })}`, signal), 'items: JSON.parse(');
    if (!Array.isArray(data)) throw fail();
    return data.flatMap(item => {
      const value = record(item);
      if (!value || typeof value.main_title !== 'string') throw fail();
      const aliases = Object.values(record(value.title_list) ?? {}).filter((v): v is string => typeof v === 'string');
      return [{ id: slug(value.slug), title: value.main_title, aliases, ...(typeof value.start_year === 'number' ? { year: value.start_year } : {}), format: value.type === 'TV Series' ? 'TV' : String(value.type).toUpperCase() }];
    });
  },
  async match(anime, signal) { return matching(anime, await this.search(anime.romaji || anime.title, signal)); },
  async episodes(value, signal): Promise<ProviderEpisode[]> {
    const title = slug(value);
    const data = await episodeRows(title, signal);
    return data.flatMap(item => {
      const row = record(item);
      if (!row || typeof row.videos_count !== 'number' || row.videos_count < 1) return [];
      const number = Number(row.slug);
      if (!Number.isInteger(number) || number < 1 || number > 10000) return [];
      const titles = record(row.title_list);
      return [{ id: idEncode({ title, slug: slug(row.slug), number }), number, kind: row.type === 'Regular Episode' ? 'regular' : 'special', audio: [], audioStatus: 'unknown', ...(typeof titles?.['5'] === 'string' ? { title: titles['5'] } : {}) }];
    });
  },
  async servers(value, signal) {
    const ep = episode(value), data = await playback(value, signal);
    return data.audio.map(audio => ({ id: idEncode({ ...ep, audio }), name: `AniZone (${audio})`, audio }));
  },
  async resolve(value, signal) {
    const selected = record(idDecode<unknown>(value, provider))?.audio;
    if (selected !== 'sub' && selected !== 'dub') throw invalid();
    const data = await playback(value, signal);
    if (!data.audio.includes(selected)) throw new ApiError('UNAVAILABLE', 'Requested AniZone audio is unavailable', 404, provider);
    return { sources: [{ url: data.url, type: 'hls' }], subtitles: data.subtitles, audioLanguage: selected === 'dub' ? 'en' : 'ja' };
  },
};
