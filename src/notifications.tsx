import { useEffect, useRef } from 'react';
import { toast, type Action, type ExternalToast } from 'sonner';

export function notify(message: string, options: Pick<ExternalToast, 'id' | 'action' | 'duration'> = {}) {
  const id = options.id ?? message;
  return toast(<button type="button" className="notification-dismiss" aria-label={`${message}. Dismiss notification`} onClick={() => toast.dismiss(id)}>{message}</button>, { ...options, id });
}

export function notifyError(error: unknown, fallback: string, action?: Action, id?: string) {
  let message = error instanceof Error ? error.message : fallback;
  const limited = (typeof error === 'object' && error !== null && 'code' in error && error.code === 'RATE_LIMITED') || /rate.?limit|too many requests|HTTP 429/i.test(message);
  if (limited) {
    if (id) toast.dismiss(id);
    message = /AniList/i.test(message) ? 'AniList rate limit reached. Try again in a minute.' : 'Too many requests. Try again in a minute.';
    action = undefined;
    id = message;
  } else if (/not configured|session (?:has )?expired/i.test(message)) {
    const settings = /AniList|session/i.test(message) ? '/settings/account' : /download|folder/i.test(message) ? '/settings/downloads' : '/settings/playback';
    action = { label: 'Open settings', onClick: () => window.location.assign(settings) };
  }
  return notify(message, { id: id ?? message, action, duration: action ? Infinity : 6000 });
}

// Keep retries current and remove component-owned actions when their controls unmount.
export function useActionNotification(id: string, retry: () => void | Promise<void>) {
  const current = useRef(retry);
  current.current = retry;
  const active = useRef(true);
  const scope = useRef(id);
  scope.current = id;
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; toast.dismiss(id); };
  }, [id]);
  return {
    clear: () => toast.dismiss(id),
    fail: (error: unknown, fallback: string) => {
      if (active.current && scope.current === id) notifyError(error, fallback, { label: 'Retry', onClick: event => { event.preventDefault(); void current.current(); } }, id);
    },
  };
}
