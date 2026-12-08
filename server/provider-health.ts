import type { ProviderHealth, ProviderHealthCheck, ProviderId } from '../shared/api';
import type { AnimeProvider } from './providers/types';
import { asApiError } from './infrastructure/errors';

const checking = (): ProviderHealthCheck => ({ status: 'checking', detail: 'Checking…', checkedAt: null });
const result = (status: ProviderHealthCheck['status'], detail: string): ProviderHealthCheck => ({ status, detail, checkedAt: Date.now() });

export function createProviderHealth(providers: AnimeProvider[], fetchSite: typeof fetch = fetch, ttlMs = 300_000, timeoutMs = 20_000) {
  const entries = new Map<ProviderId, ProviderHealth>();
  const expires = new Map<ProviderId, number>();
  const active = new Set<ProviderId>();
  const stop = new AbortController();
  let running = false;

  async function bounded(operation: (signal: AbortSignal) => Promise<ProviderHealthCheck>) {
    const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(timeoutMs)]);
    let abort: () => void = () => {};
    try {
      return await Promise.race([operation(signal), new Promise<ProviderHealthCheck>((_, reject) => {
        abort = () => reject(signal.reason);
        if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
      })]);
    } catch (error) {
      const failure = asApiError(error);
      if (failure.code === 'UPSTREAM_BLOCKED' || failure.code === 'RATE_LIMITED') return result('blocked', 'Provider blocked or rate-limited this check.');
      if (failure.code === 'TIMEOUT') return result('unreachable', 'Check timed out from this Moewatch host.');
      return result('failed', 'Provider request or response processing failed.');
    } finally { signal.removeEventListener('abort', abort); }
  }

  async function site(provider: AnimeProvider, signal: AbortSignal): Promise<ProviderHealthCheck> {
    if (!provider.website) return result('unknown', 'No website address is configured for this adapter.');
    let response: Response;
    try { response = await fetchSite(provider.website, { signal, headers: { 'User-Agent': 'Moewatch health check', Accept: 'text/html' } }); }
    catch (error) { if (signal.aborted) throw error; return result('unreachable', 'Website could not be reached from this Moewatch host.'); }
    if (!response.ok) {
      await response.body?.cancel();
      if ([401, 403, 429].includes(response.status)) return result('blocked', `Website returned HTTP ${response.status}; availability is inconclusive.`);
      if (response.status >= 500) return result('failed', `Website returned HTTP ${response.status}.`);
      return result('unknown', `Website returned HTTP ${response.status}.`);
    }
    // Some anti-bot challenges return HTTP 200. Inspect only the beginning of the page.
    const reader = response.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      try {
        while (html.length < 65_536) {
          const chunk = await reader.read();
          if (chunk.done) break;
          html += decoder.decode(chunk.value, { stream: true }).slice(0, 65_536 - html.length);
        }
      } finally { await reader.cancel(); }
    }
    if (/cf-chl-|\/cdn-cgi\/challenge-platform|<title>\s*Just a moment/i.test(html)) return result('blocked', 'Website returned a browser challenge; availability is inconclusive.');
    return result('working', 'Website responded successfully from this Moewatch host.');
  }

  async function integration(provider: AnimeProvider, signal: AbortSignal): Promise<ProviderHealthCheck> {
    if (!provider.configured) return result('unconfigured', 'Moewatch adapter is not configured.');
    const titles = await provider.search('Naruto', signal);
    const title = titles.find(title => /naruto/i.test(title.title)) || titles[0];
    if (!title) return result('unknown', 'Search succeeded but returned no sample title to test.');
    const episodes = await provider.episodes(title.id, signal);
    const episode = episodes.find(episode => episode.kind === 'regular') || episodes[0];
    if (!episode) return result('unknown', 'Episode lookup succeeded but returned no sample episode.');
    const servers = await provider.servers(episode.id, signal);
    const server = servers[0];
    if (!server) return result('failed', 'Sample episode returned no playback servers.');
    const playback = await provider.resolve(server.id, signal);
    if (!playback.sources.length) return result('failed', 'Sample server returned no playable source.');
    return result('working', 'Sample search, episodes, servers and source resolution succeeded. Stream delivery is not tested.');
  }

  async function run() {
    if (running || stop.signal.aborted) return;
    running = true;
    const queue = providers.filter(provider => active.has(provider.id));
    async function worker() {
      while (queue.length && !stop.signal.aborted) {
        const provider = queue.shift();
        if (!provider) return;
        const entry = entries.get(provider.id);
        if (!entry) continue;
        await Promise.all([
          bounded(signal => site(provider, signal)).then(check => { entry.site = check; }),
          bounded(signal => integration(provider, signal)).then(check => { entry.integration = check; }),
        ]);
        expires.set(provider.id, Date.now() + ttlMs);
        active.delete(provider.id);
      }
    }
    try { await Promise.all([worker(), worker()]); }
    finally { running = false; if (active.size && !stop.signal.aborted) void run(); }
  }

  return {
    read() {
      if (stop.signal.aborted) return [...entries.values()];
      for (const provider of providers) {
        if (!active.has(provider.id) && (expires.get(provider.id) || 0) <= Date.now()) {
          entries.set(provider.id, { id: provider.id, integration: checking(), site: checking() });
          active.add(provider.id);
        }
      }
      void run();
      return [...entries.values()];
    },
    close() { stop.abort(); },
  };
}
