import type { ApiErrorBody, ApiErrorCode, AvailabilityResponse, PlaybackRequest, PlaybackResponse, ProviderId, ProviderStatus, ProviderHealth, ServersResponse, AudioPreference } from '../shared/api';
import { providerIds, type ProviderHealthCheck } from '../shared/api';

export const providerNames = { reanime: 'Re:Anime', anikoto: 'KotoPlay / AniKoto', miruro: 'Miruro', mkissa: 'mKissa', gotaku: 'Gotaku', anipm: 'ani.pm', anizone: 'AniZone', kickassanime: 'KickAssAnime' };
export const providerIcons: Record<ProviderId, string> = { reanime: '/providers/reanime.png', anikoto: '/providers/anikoto.png', miruro: '/providers/miruro.png', gotaku: '/providers/gotaku.png', mkissa: '/providers/mkissa.png', anipm: '/providers/anipm.png', anizone: '/providers/anizone.png', kickassanime: '/providers/kickassanime.ico' };

export class ApiError extends Error {
  constructor(public code: ApiErrorCode, message: string, public attempts: ApiErrorBody['attempts'] = []) { super(message); }
}

export async function apiRequest<Result>(path: string, options: RequestInit = {}, timeoutMs = 45000): Promise<Result> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  const response = await fetch(`/api/v1${path}`, { ...options, signal, headers: { Accept: 'application/json', ...options.headers } });
  let body;
  try { body = await response.json(); }
  catch { throw new ApiError('UNAVAILABLE', `Moewatch API HTTP ${response.status}. Restart the server and retry.`); }
  if (!body || typeof body !== 'object') throw new ApiError('UPSTREAM_ERROR', 'Moewatch returned an invalid response.');
  const error = body.error && typeof body.error === 'object' ? body.error : null;
  if (!response.ok || error) throw new ApiError(error?.code || 'UPSTREAM_ERROR', error?.message || (typeof body.error === 'string' ? body.error : `Moewatch API HTTP ${response.status}`), body.attempts);
  return body as Result;
}

export async function fetchProviders(signal?: AbortSignal) {
  const result = await apiRequest<{ providers: ProviderStatus[] }>('/providers', { signal });
  if (!Array.isArray(result.providers)) throw new ApiError('UPSTREAM_ERROR', 'Moewatch returned invalid provider data.');
  return result;
}
export async function fetchProviderHealth(signal?: AbortSignal) {
  const result = await apiRequest<{ providers: unknown }>('/providers/health', { signal });
  function check(value: unknown): value is ProviderHealthCheck {
    return typeof value === 'object' && value !== null && 'status' in value && typeof value.status === 'string' &&
      ['checking', 'working', 'failed', 'blocked', 'unreachable', 'unknown', 'unconfigured'].includes(value.status) &&
      'detail' in value && typeof value.detail === 'string' && 'checkedAt' in value &&
      (value.checkedAt === null || typeof value.checkedAt === 'number' && Number.isFinite(value.checkedAt));
  }
  function entry(value: unknown): value is ProviderHealth {
    return typeof value === 'object' && value !== null && 'id' in value && providerIds.some(id => id === value.id) &&
      'integration' in value && check(value.integration) && 'site' in value && check(value.site);
  }
  if (!Array.isArray(result.providers) || !result.providers.every(entry)) throw new ApiError('UPSTREAM_ERROR', 'Moewatch returned invalid provider health data.');
  return { providers: result.providers };
}
export async function fetchAvailability(animeId: number, signal?: AbortSignal, provider?: ProviderId) {
  const result = await apiRequest<AvailabilityResponse>(`/anime/${animeId}/availability${provider ? `?provider=${provider}` : ""}`, { signal });
  if (!Array.isArray(result.providers) || !result.providers.every(entry => entry && Array.isArray(entry.episodes))) throw new ApiError('UPSTREAM_ERROR', 'Moewatch returned invalid episode data.');
  return result;
}
export const fetchServers = (animeId: number, episode: number, provider: ProviderId, audio: AudioPreference, signal?: AbortSignal) => apiRequest<ServersResponse>(`/anime/${animeId}/episodes/${episode}/servers?provider=${provider}&audio=${audio}`, { signal });
export const resolvePlayback = (request: PlaybackRequest, signal?: AbortSignal) => apiRequest<PlaybackResponse>('/playback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal }, 90000);
