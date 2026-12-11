import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { apiRequest } from '../api';
import { notify } from '../notifications';
import type { DownloadsResponse } from '../../shared/downloads';

type DownloadsContextValue = { data: DownloadsResponse | null; loading: boolean; error: string; refresh: () => Promise<void> };
const Context = createContext<DownloadsContextValue>({ data: null, loading: true, error: '', refresh: async () => {} });
export const useDownloads = () => useContext(Context);

export function DownloadsProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<DownloadsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const request = useRef(0);
  const previous = useRef<DownloadsResponse | null>(null);
  const refresh = useCallback(async () => {
    const current = ++request.current;
    try {
      const result = await apiRequest<DownloadsResponse>('/downloads');
      if (current !== request.current) return;
      if (!Array.isArray(result.downloads) || typeof result.location !== 'string' || !result.storage) throw new Error('Moewatch returned invalid download data.');
      for (const job of result.downloads) {
        const old = previous.current?.downloads.find(item => item.id === job.id);
        if (old?.episodes.some(episode => episode.status !== 'complete') && job.episodes.length && job.episodes.every(episode => episode.status === 'complete')) {
          notify(`${job.anime.title} is ready to watch offline.`, { id: `download-ready-${job.id}`, action: { label: 'View downloads', onClick: () => window.location.assign('/library') } });
        }
      }
      previous.current = result;
      setData(result); setError('');
    }
    catch (failure) { if (current === request.current) setError(failure instanceof Error ? failure.message : 'Downloads could not be loaded.'); }
    finally { if (current === request.current) setLoading(false); }
  }, []);
  useEffect(() => {
    let stopped = false;
    let timeout: ReturnType<typeof setTimeout>;
    const poll = async () => { await refresh(); if (!stopped) timeout = setTimeout(poll, 2000); };
    void poll();
    return () => { stopped = true; ++request.current; clearTimeout(timeout); };
  }, [refresh]);
  return <Context.Provider value={{ data, loading, error, refresh }}>{children}</Context.Provider>;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${Math.max(0, bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)) - 1);
  return `${(bytes / 1024 ** (index + 1)).toFixed(index > 0 ? 1 : 0)} ${units[index]}`;
}
