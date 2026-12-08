import type { AudioPreference, ProviderId } from '../../shared/api';
import { ApiError } from '../infrastructure/errors';
import { request } from './common';

export function trustedMedia(value: unknown, hosts: string[], provider: ProviderId): string {
  try {
    if (typeof value !== 'string' || value.length > 4096) throw Error();
    const url = new URL(value);
    if (url.protocol !== 'https:' || !hosts.includes(url.host) || url.username || url.password || url.hash) throw Error();
    return url.href;
  } catch { throw new ApiError('UPSTREAM_BLOCKED', 'Unsafe provider media URL', 502, provider); }
}

export async function audioLanguages(url: string, provider: ProviderId, signal: AbortSignal, referer?: string): Promise<AudioPreference[]> {
  const text = await (await request(url, provider, signal, referer)).text();
  if (!text.startsWith('#EXTM3U')) throw new ApiError('UNSUPPORTED_MEDIA', 'Invalid HLS master', 502, provider);
  const audio = text.split(/\r?\n/).filter(line => /^#EXT-X-MEDIA:.*\bTYPE=AUDIO(?:,|$)/.test(line) && !/commentary/i.test(line));
  return (['sub', 'dub'] as const).filter(language => audio.some(line => (language === 'sub' ? /\bLANGUAGE="(?:ja|jpn|Japanese)"/i : /\bLANGUAGE="(?:en|eng|English)"/i).test(line)));
}

export function htmlAttribute(value: string): string {
  return value.replace(/&(?:quot|amp|apos|lt|gt|#\d+|#x[\da-f]+);/gi, entity => {
    const named: Record<string, string> = { '&quot;': '"', '&amp;': '&', '&apos;': "'", '&lt;': '<', '&gt;': '>' };
    if (named[entity]) return named[entity];
    const code = entity.startsWith('&#x') ? parseInt(entity.slice(3), 16) : parseInt(entity.slice(2), 10);
    return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}
