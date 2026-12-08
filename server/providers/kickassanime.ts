import type { ProviderEpisode, ProviderServer, ResolvedPlayback } from '../../shared/api';
import { ApiError } from '../infrastructure/errors';
import { idDecode, idEncode, matching, origin, record, request } from './common';
import { audioLanguages, htmlAttribute, trustedMedia } from './direct-hls';
import type { AnimeProvider } from './types';

const provider = 'kickassanime';
const base = origin(process.env.MOEWATCH_KICKASSANIME_ORIGIN || 'https://kaa.lt', provider);
const referer = 'https://krussdomi.com/';
const fail = () => new ApiError('UPSTREAM_ERROR', 'Invalid KickAssAnime response', 502, provider);
const invalid = () => new ApiError('INVALID_REQUEST', 'Invalid KickAssAnime ID', 400, provider);
function slug(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z0-9-]{1,150}$/.test(value)) throw invalid();
  return value;
}
async function api(path: string, signal: AbortSignal, body?: unknown): Promise<unknown> {
  const response = await request(base + '/api/' + path, provider, signal, base + '/', body === undefined ? undefined : { 'Content-Type': 'application/json' }, body === undefined ? undefined : JSON.stringify(body));
  try { return await response.json(); } catch { throw fail(); }
}
type Episode = { title: string; number: number; routes: { slug: string; locale: string }[] };
function episode(value: string): Episode {
  const data = record(idDecode<unknown>(value, provider));
  if (!data || typeof data.number !== 'number' || !Number.isInteger(data.number) || data.number < 1 || data.number > 10000 || !Array.isArray(data.routes) || !data.routes.length || data.routes.length > 2) throw invalid();
  const routes = data.routes.map(item => {
    const row = record(item);
    if (!row || row.locale !== 'ja-JP' && row.locale !== 'en-US') throw invalid();
    return { slug: slug(row.slug), locale: row.locale };
  });
  return { title: slug(data.title), number: data.number, routes };
}
function tagged(value: unknown): unknown {
  if (!Array.isArray(value) || value[0] !== 0) throw fail();
  return value[1];
}
export function parseKickassPlayer(html: string): ResolvedPlayback {
  const raw = html.match(/\bprops="([^"]*?&quot;manifest&quot;[^"]*)"/)?.[1];
  if (!raw) throw fail();
  let props: Record<string, unknown> | undefined;
  try { props = record(JSON.parse(htmlAttribute(raw))); } catch { throw fail(); }
  if (!props) throw fail();
  const url = trustedMedia(tagged(props.manifest), ['hls.krussdomi.com'], provider);
  const tracks = props.subtitles;
  if (!Array.isArray(tracks) || tracks[0] !== 1 || !Array.isArray(tracks[1])) throw fail();
  const subtitles: ResolvedPlayback['subtitles'] = tracks[1].map((entry: unknown) => {
    const row = record(tagged(entry));
    if (!row) throw fail();
    const language = tagged(row.language), label = tagged(row.name);
    if (typeof language !== 'string' || typeof label !== 'string') throw fail();
    return { url: trustedMedia(tagged(row.src), ['subst.krussdomi.com'], provider), language, label, format: 'vtt' };
  });
  return { sources: [{ url, type: 'hls' }], subtitles, headers: { Referer: referer, Origin: 'https://krussdomi.com' } };
}
async function selections(ep: Episode, signal: AbortSignal) {
  const found: { route: string; player: string; data: ResolvedPlayback; audio: ('sub' | 'dub')[] }[] = [];
  for (const route of ep.routes) {
    const detail = record(await api(`show/${ep.title}/episode/ep-${ep.number}-${route.slug}`, signal));
    if (!detail || detail.show_slug !== ep.title || detail.episode_number !== ep.number || detail.slug !== route.slug || detail.language !== route.locale || !Array.isArray(detail.servers)) throw fail();
    for (const value of detail.servers) {
      const server = record(value);
      if (typeof server?.src !== 'string') continue;
      const url = new URL(server.src);
      if (url.origin !== 'https://krussdomi.com' || url.pathname !== '/cat-player/player') continue;
      const player = trustedMedia(server.src, ['krussdomi.com'], provider);
      const html = await (await request(player, provider, signal, base + '/')).text();
      // Only the verified HLS player is supported; other KAA players use different media protocols.
      if (!html.includes('https://hls.krussdomi.com/')) continue;
      const data = parseKickassPlayer(html);
      const audio = await audioLanguages(data.sources[0].url, provider, signal, referer);
      found.push({ route: route.slug, player, data, audio });
    }
  }
  return found;
}
export const kickassanime: AnimeProvider = {
  id: provider, name: 'KickAssAnime', configured: true, website: base,
  async search(query, signal) {
    if (!query.trim() || query.length > 200) throw invalid();
    const data = await api('search', signal, { query: query.trim() });
    if (!Array.isArray(data)) throw fail();
    return data.map(item => {
      const row = record(item);
      if (!row || typeof row.title !== 'string') throw fail();
      return { id: slug(row.slug), title: typeof row.title_en === 'string' && row.title_en ? row.title_en : row.title, aliases: [row.title], ...(typeof row.year === 'number' ? { year: row.year } : {}), ...(typeof row.type === 'string' ? { format: row.type.toUpperCase() } : {}) };
    });
  },
  async match(anime, signal) { return matching(anime, await this.search(anime.romaji || anime.title, signal)); },
  async episodes(value, signal): Promise<ProviderEpisode[]> {
    const title = slug(value), detail = record(await api(`show/${title}`, signal));
    if (!detail || detail.slug !== title || !Array.isArray(detail.locales)) throw fail();
    const episodes = new Map<number, { ep: Episode; title?: string }>();
    const locales = detail.locales;
    for (const locale of ['ja-JP', 'en-US'].filter(locale => locales.includes(locale))) {
      const first = record(await api(`show/${title}/episodes?ep=1&lang=${locale}`, signal));
      if (!first || !Array.isArray(first.pages) || first.pages.length > 200) throw fail();
      const starts = first.pages.map(item => {
        const page = record(item);
        const start = Array.isArray(page?.eps) ? page.eps[0] : undefined;
        if (typeof start !== 'number' || !Number.isInteger(start) || start < 1 || start > 10000) throw fail();
        return start;
      });
      for (const [index, start] of starts.entries()) {
        const page = index === 0 ? first : record(await api(`show/${title}/episodes?ep=${start}&lang=${locale}`, signal));
        if (!page || !Array.isArray(page.result)) throw fail();
        for (const value of page.result) {
          const row = record(value), number = row?.episode_number;
          if (!row || typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > 10000) continue;
          const item = episodes.get(number) ?? { ep: { title, number, routes: [] }, ...(typeof row.title === 'string' ? { title: row.title } : {}) };
          if (!item.ep.routes.some(route => route.locale === locale)) item.ep.routes.push({ slug: slug(row.slug), locale });
          episodes.set(number, item);
        }
      }
    }
    return [...episodes.values()].map(({ ep, title }) => ({ id: idEncode(ep), number: ep.number, kind: 'regular' as const, audio: [], audioStatus: 'unknown' as const, ...(title ? { title } : {}) })).sort((a, b) => a.number - b.number);
  },
  async servers(value, signal): Promise<ProviderServer[]> {
    const ep = episode(value), found = await selections(ep, signal);
    return found.flatMap((entry, index) => entry.audio.map(audio => ({ id: idEncode({ ...ep, route: entry.route, index, audio }), name: `VidStreaming ${index + 1} (${audio})`, audio })));
  },
  async resolve(value, signal) {
    const ep = episode(value), selected = record(idDecode<unknown>(value, provider));
    if (!selected || selected.audio !== 'sub' && selected.audio !== 'dub' || !Number.isSafeInteger(selected.index)) throw invalid();
    const entry = (await selections(ep, signal)).find((entry, index) => index === selected.index && entry.route === selected.route);
    if (!entry || !entry.audio.includes(selected.audio)) throw new ApiError('UNAVAILABLE', 'KickAssAnime server or audio is unavailable', 404, provider);
    return { ...entry.data, audioLanguage: selected.audio === 'dub' ? 'en' : 'ja' };
  },
};
