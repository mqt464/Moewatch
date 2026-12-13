import { randomBytes } from 'node:crypto';
import { Agent as HttpAgent, request as httpRequest, type ClientRequestArgs, type IncomingMessage, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import { Agent as HttpsAgent, request as httpsRequest } from 'node:https';
import type { LookupFunction } from 'node:net';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { ApiError } from './errors';
import type { MediaEncryption } from '../../shared/api';
import { decodeGotakuPlaylist, decodeGotakuSegment, gotakuPlaylistPath } from '../extractors/gotaku';
import { directProviderRequest } from './provider-http';
import { validated } from './network';

type PlaylistOptions = { hls?: boolean; playlistKey?: string; audioLanguage?: 'ja' | 'en'; mediaEncryption?: MediaEncryption };
export function downloadRetryAfter(status: number, value: string | undefined, now = Date.now()): number | undefined {
  if (status !== 429 && status !== 503) return;
  const parsed = value && (/^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now);
  return Math.min(60000, Math.max(status === 429 ? 30000 : 0, typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : 0));
}
type Token = { url: string; origin: string; headers: Record<string, string>; expires: number; key: string; playlist: PlaylistOptions };
export const mediaTokenTtlMs = 2 * 60 * 60_000;

type PinnedOptions = ClientRequestArgs & { mediaAddress?: string; mediaFamily?: number };
export function createMediaAgents() {
  // A changed DNS pin must never reuse a connection to the previous address.
  class HttpPool extends HttpAgent {
    getName(options: PinnedOptions) { return `${super.getName(options)}:${options.mediaAddress}:${options.mediaFamily}`; }
  }
  class HttpsPool extends HttpsAgent {
    getName(options: PinnedOptions) { return `${super.getName(options)}:${options.mediaAddress}:${options.mediaFamily}`; }
  }
  const options = { keepAlive: true, maxSockets: 8, maxFreeSockets: 4, maxTotalSockets: 32, timeout: 15000 };
  return { http: new HttpPool(options), https: new HttpsPool(options) };
}

export function pinnedLookup(pinned: { address: string; family: 4 | 6 }): LookupFunction {
  return (_hostname, options, callback) => {
    if (options.all) callback(null, [pinned]);
    else callback(null, pinned.address, pinned.family);
  };
}


function safeHeaders(input: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(input)) {
    if (/^[!#$%&'*+.^_`|~\w-]+$/.test(name) && !/^(host|connection|transfer-encoding|content-length|proxy-authorization)$/i.test(name) && !/[\r\n]/.test(value)) result[name] = value;
  }
  return result;
}

function crossHostHeaders(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => /^(referer|origin|user-agent|accept)$/i.test(name)));
}

export async function rewritePlaylist(text: string, base: URL, issue: (url: URL, playlist: boolean) => Promise<string>): Promise<string> {
  const lines = text.split(/\r?\n/);
  const master = lines.some(line => line.startsWith('#EXT-X-STREAM-INF:'));
  let references = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (line.startsWith('#')) {
      for (const reference of line.matchAll(/URI=("|')(.*?)\1/g)) {
        if (++references > 8192) throw new ApiError('UNSUPPORTED_MEDIA', 'Too many playlist assets', 502);
        const playlist = /^#EXT-X-(?:MEDIA|I-FRAME-STREAM-INF|IMAGE-STREAM-INF|RENDITION-REPORT):/.test(line);
        const target = await issue(new URL(reference[2], base), playlist);
        lines[index] = lines[index].replace(reference[0], `URI=${reference[1]}${target}${reference[1]}`);
      }
    } else if (line.trim()) {
      if (++references > 8192) throw new ApiError('UNSUPPORTED_MEDIA', 'Too many playlist assets', 502);
      lines[index] = await issue(new URL(line.trim(), base), master);
    }
  }
  return lines.join('\n');
}

export function preparePlaylist(text: string, options: PlaylistOptions): string {
  if (!text.startsWith('#EXTM3U') && options.playlistKey) {
    const encoded = text.trim();
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new ApiError('UNSUPPORTED_MEDIA', 'Invalid encrypted playlist', 502);
    const data = Buffer.from(encoded, 'base64'), key = Buffer.from(options.playlistKey, 'base64');
    if (key.length !== 32) throw new ApiError('UNSUPPORTED_MEDIA', 'Invalid playlist key', 502);
    for (let i = 0; i < data.length; i++) data[i] ^= key[i % key.length];
    text = data.toString('utf8');
  }
  if (!text.startsWith('#EXTM3U')) throw new ApiError('UNSUPPORTED_MEDIA', 'Invalid HLS playlist', 502);
  if (!options.audioLanguage) return text;
  const lines = text.split(/\r?\n/);
  const audio = lines.filter(line => /^#EXT-X-MEDIA:.*\bTYPE=AUDIO(?:,|$)/.test(line));
  if (!audio.length) return text;
  const language = options.audioLanguage === 'ja' ? /\bLANGUAGE="(?:ja|jpn|Japanese)"/i : /\bLANGUAGE="(?:en|eng|English)"/i;
  const candidates = audio.filter(line => language.test(line) && !/commentary/i.test(line));
  const selected = [...new Set(candidates.map(line => line.match(/\bGROUP-ID="([^"]+)"/)?.[1]))].flatMap(group => {
    const tracks = candidates.filter(line => line.match(/\bGROUP-ID="([^"]+)"/)?.[1] === group);
    const chosen = tracks.find(line => /original/i.test(line)) ?? tracks.find(line => /\bDEFAULT=YES\b/.test(line)) ?? tracks[0];
    return chosen ? [chosen] : [];
  });
  const groups = new Set(audio.map(line => line.match(/\bGROUP-ID="([^"]+)"/)?.[1]));
  if ([...groups].some(group => !selected.some(line => line.includes(`GROUP-ID="${group}"`)))) throw new ApiError('UNSUPPORTED_MEDIA', 'Requested audio language is unavailable', 502);
  return lines.filter(line => !audio.includes(line) || selected.includes(line)).map(line => {
    if (!selected.includes(line)) return line;
    for (const attribute of ['DEFAULT', 'AUTOSELECT']) {
      const pattern = new RegExp(`\\b${attribute}=(?:YES|NO)`);
      line = pattern.test(line) ? line.replace(pattern, `${attribute}=YES`) : `${line},${attribute}=YES`;
    }
    return line;
  }).join('\n');
}

export function mediaAssetKind(url: URL, type: string, options: PlaylistOptions): 'playlist' | 'gotaku-segment' | 'binary' {
  if (options.mediaEncryption?.type === 'gotaku') {
    if (gotakuPlaylistPath.test(url.pathname)) return 'playlist';
    if (/^\/s\/\d+\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9]+)?$/.test(url.pathname)) return 'gotaku-segment';
  }
  return options.hls === true || url.pathname.toLowerCase().endsWith('.m3u8') || /mpegurl/i.test(type) ? 'playlist' : 'binary';
}

export function decodeMediaPlaylist(packet: Buffer, url: URL, options: PlaylistOptions): string {
  const text = options.mediaEncryption?.type === 'gotaku' ? decodeGotakuPlaylist(packet, url, options.mediaEncryption) : packet.toString('utf8');
  return preparePlaylist(text, options);
}

export async function* decodeMediaSegments(body: AsyncIterable<Buffer>, url: URL, offset: number, options: PlaylistOptions): AsyncGenerator<Buffer> {
  for await (const chunk of body) {
    yield options.mediaEncryption?.type === 'gotaku' ? decodeGotakuSegment(chunk, url, offset, options.mediaEncryption) : chunk;
    offset += chunk.length;
  }
}

type MediaResponse = AsyncIterable<Buffer> & { statusCode?: number; headers: IncomingHttpHeaders; destroy(): unknown; resume(): unknown };

async function upstream(url: URL, headers: Record<string, string>, method: 'GET' | 'HEAD', signal: AbortSignal, agents: ReturnType<typeof createMediaAgents>, redirects = 0): Promise<{ response: MediaResponse; url: URL }> {
  if (redirects > 5) throw new ApiError('UPSTREAM_BLOCKED', 'Too many media redirects', 502);
  const pinned = await validated(url);
  if (url.origin === 'https://media.settlar.io') {
    const result = await directProviderRequest(url, { signal, headers, method });
    const bytes = Buffer.from(await result.arrayBuffer());
    const response = Object.assign(Readable.from([bytes]), {
      statusCode: result.status,
      headers: { ...Object.fromEntries(result.headers), ...(method === 'GET' ? { 'content-length': String(bytes.length) } : {}) },
    });
    return { response, url };
  }
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    const options = {
      method, headers, signal, timeout: 12_000,
      lookup: pinnedLookup(pinned),
      mediaAddress: pinned.address, mediaFamily: pinned.family,
      agent: url.protocol === 'https:' ? agents.https : agents.http,
    };
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, options, resolve);
    request.on('timeout', () => request.destroy(new ApiError('TIMEOUT', 'Media upstream timed out', 504)));
    request.on('error', reject);
    request.end();
  });
  if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0)) {
    const location = response.headers.location;
    response.destroy();
    if (!location) throw new ApiError('UPSTREAM_ERROR', 'Media redirect lacks location');
    const next = new URL(location, url);
    await validated(next);
    return upstream(next, next.origin === url.origin ? headers : crossHostHeaders(headers), method, signal, agents, redirects + 1);
  }
  return { response, url };
}

export function createMediaProxy() {
  function rewrite(text: string, url: URL, item: Token) {
    return rewritePlaylist(text, url, (child, hls) => issue(child.href,
      child.origin === item.origin ? item.headers : crossHostHeaders(item.headers),
      item.expires, { ...item.playlist, hls }));
  }
  const agents = createMediaAgents();
  const tokens = new Map<string, Token>();
  const tokenKeys = new Map<string, string>();
  let nextExpiry = Infinity;
  function remove(token: string) {
    const entry = tokens.get(token);
    if (entry) tokenKeys.delete(entry.key);
    tokens.delete(token);
  }
  async function issue(rawUrl: string, rawHeaders: Record<string, string> = {}, expiresAt?: number, playlist: PlaylistOptions = {}): Promise<string> {
    let url: URL;
    try { url = new URL(rawUrl); } catch { throw new ApiError('UNSUPPORTED_MEDIA', 'Invalid media URL', 400); }
    if (expiresAt !== undefined && !Number.isFinite(expiresAt)) throw new ApiError('UNSUPPORTED_MEDIA', 'Invalid media expiry', 502);
    const headers = safeHeaders(rawHeaders);
    const key = JSON.stringify([url.href, Object.entries(headers).sort(([first], [second]) => first.localeCompare(second)), expiresAt ?? null, playlist]);
    const existing = tokenKeys.get(key);
    if (existing && (tokens.get(existing)?.expires ?? 0) > Date.now()) return `/media/${existing}`;
    await validated(url);
    // Another request may have issued the same token during DNS validation.
    const now = Date.now();
    const concurrent = tokenKeys.get(key);
    if (concurrent && (tokens.get(concurrent)?.expires ?? 0) > now) return `/media/${concurrent}`;
    const token = randomBytes(24).toString('base64url');
    const expires = Math.min(now + mediaTokenTtlMs, expiresAt ?? Infinity);
    if (expires <= now) throw new ApiError('SOURCE_EXPIRED', 'Media source expired', 410);
    // A playlist can issue thousands of tokens before even one expires.
    if (now >= nextExpiry) {
      nextExpiry = Infinity;
      for (const [tokenId, item] of tokens) {
        if (item.expires <= now) remove(tokenId);
        else nextExpiry = Math.min(nextExpiry, item.expires);
      }
    }
    nextExpiry = Math.min(nextExpiry, expires);
    while (tokens.size >= 16384) remove(tokens.keys().next().value!);
    tokens.set(token, { url: url.href, origin: url.origin, headers, expires, key, playlist });
    tokenKeys.set(key, token);
    return `/media/${token}`;
  }

  async function handle(token: string, method: 'GET' | 'HEAD', range: string | undefined, response: ServerResponse, signal: AbortSignal): Promise<void> {
    const item = tokens.get(token);
    if (!item || item.expires <= Date.now()) throw new ApiError('SOURCE_EXPIRED', 'Media token expired', 410);
    const headers: Record<string, string> = { ...item.headers, 'Accept-Encoding': 'identity' };
    if (range) {
      if (!/^bytes=\d*-\d*(?:,\d*-\d*){0,4}$/.test(range)) throw new ApiError('INVALID_REQUEST', 'Invalid Range header', 400);
      if (item.playlist.mediaEncryption && range.includes(',')) throw new ApiError('INVALID_REQUEST', 'Encrypted media requires a single byte range', 400);
      headers.Range = range;
    }
    const { response: source, url } = await upstream(new URL(item.url), headers, method, signal, agents);
    const status = source.statusCode ?? 502;
    if (status < 200 || status >= 300) {
      source.destroy();
      throw new ApiError(status === 403 ? 'UPSTREAM_BLOCKED' : 'UPSTREAM_ERROR', `Media upstream HTTP ${status}`, 502);
    }
    const kind = mediaAssetKind(url, String(source.headers['content-type'] ?? ''), item.playlist);
    const playlist = method === 'GET' && kind === 'playlist';
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control']) {
      const value = source.headers[name];
      if (value && !(kind === 'playlist' && name === 'content-length')) response.setHeader(name, value);
    }
    response.setHeader('x-content-type-options', 'nosniff');
    if (kind === 'gotaku-segment') response.setHeader('content-type', 'video/mp2t');
    if (kind === 'playlist') response.setHeader('content-type', 'application/vnd.apple.mpegurl');
    if (!playlist) {
      const contentRange = String(source.headers['content-range'] ?? '').match(/^bytes (\d+)-\d+\//);
      if (kind === 'gotaku-segment' && status === 206 && !contentRange) { source.destroy(); throw new ApiError('UPSTREAM_ERROR', 'Invalid encrypted media range', 502); }
      response.writeHead(status);
      if (method === 'HEAD') { source.resume(); response.end(); return; }
      let bytes = 0;
      const body = kind === 'gotaku-segment' ? decodeMediaSegments(source, url, contentRange ? Number(contentRange[1]) : 0, item.playlist) : source;
      for await (const chunk of body) {
        if (signal.aborted) break;
        bytes += chunk.length;
        if (bytes > 2 * 1024 * 1024 * 1024) { source.destroy(); response.destroy(); return; }
        if (!response.write(chunk)) await once(response, 'drain', { signal });
      }
      response.end();
      return;
    }
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of source) {
      length += chunk.length;
      if (length > 2 * 1024 * 1024) { source.destroy(); throw new ApiError('UNSUPPORTED_MEDIA', 'Playlist too large', 502); }
      chunks.push(chunk);
    }
    const text = decodeMediaPlaylist(Buffer.concat(chunks), url, item.playlist);
    const rewritten = await rewrite(text, url, item);
    response.setHeader('content-type', 'application/vnd.apple.mpegurl');
    response.writeHead(status);
    response.end(rewritten);
  }
  async function read(path: string, signal: AbortSignal, offset = 0, validator?: string) {
    const item = tokens.get(path.replace(/^\/media\//, ''));
    if (!item || item.expires <= Date.now()) throw new ApiError('SOURCE_EXPIRED', 'Media token expired', 410);
    // Without a validator, restart rather than risk appending a changed file.
    const resume = offset && validator;
    const { response, url } = await upstream(new URL(item.url), { ...item.headers, 'Accept-Encoding': 'identity', ...(resume ? { Range: `bytes=${offset}-`, 'If-Range': validator } : {}) }, 'GET', signal, agents);
    if (response.statusCode !== 200 && !(offset && response.statusCode === 206)) {
      response.destroy();
      const header = response.headers['retry-after'];
      throw Object.assign(new ApiError('UPSTREAM_ERROR', `Download source HTTP ${response.statusCode}`, 502), {
        retryable: [408, 429, 500, 502, 503, 504].includes(response.statusCode || 0),
        retryAfterMs: downloadRetryAfter(response.statusCode || 0, Array.isArray(header) ? header[0] : header),
      });
    }
    const type = String(response.headers['content-type'] || 'application/octet-stream');
    const kind = mediaAssetKind(url, type, item.playlist);
    const range = String(response.headers['content-range'] || '').match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    const start = response.statusCode === 206 ? Number(range?.[1]) : 0;
    if (response.statusCode === 206 && (!range || start !== offset || Number(range[2]) < start || Number(range[3]) <= Number(range[2]))) {
      response.destroy(); throw new ApiError('UPSTREAM_ERROR', 'Invalid download byte range', 502);
    }
    if (kind === 'playlist') {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response) {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) { response.destroy(); throw new ApiError('UNSUPPORTED_MEDIA', 'Playlist too large', 502); }
        chunks.push(chunk);
      }
      const text = decodeMediaPlaylist(Buffer.concat(chunks), url, item.playlist);
      const playlist = await rewrite(text, url, item);
      return { body: (async function* () { yield Buffer.from(playlist); })(), type: 'application/vnd.apple.mpegurl', length: Buffer.byteLength(playlist) };
    }
    const etag = response.headers.etag;
    const nextValidator = etag && !etag.startsWith('W/') ? etag : response.headers['last-modified'];
    return { body: kind === 'gotaku-segment' ? decodeMediaSegments(response, url, start, item.playlist) : response as AsyncIterable<Buffer>, type: kind === 'gotaku-segment' ? 'video/mp2t' : type, length: Number(response.headers['content-length']) || 0, offset: start, validator: nextValidator };
  }
  return { issue, handle, read, close: () => { agents.http.destroy(); agents.https.destroy(); } };
}
