import { invoke, isTauri } from '@tauri-apps/api/core';
import { useEffect, type RefObject } from 'react';

let queue = Promise.resolve();
let lastError = '';
export function getMediaIntegrationError() { return lastError; }
function send(playing: boolean) {
  queue = queue.then(() => invoke<void>('set_media_playing', { playing })).catch(error => {
    lastError = String(error);
    window.dispatchEvent(new CustomEvent('moewatch-media-error', { detail: lastError }));
  });
}

export function useMediaIntegration(videoRef: RefObject<HTMLVideoElement | null>, enabled: boolean, sourceUrl: string) {
  useEffect(() => {
    const video = videoRef.current;
    if (!enabled || !isTauri() || !video) return;
    return observeMediaPlayback(video, send);
  }, [videoRef, enabled, sourceUrl]);
}

export function observeMediaPlayback(video: Pick<HTMLVideoElement, 'addEventListener' | 'removeEventListener' | 'paused' | 'readyState'>, notify: (playing: boolean) => void) {
    let playing = false;
    const start = () => { playing = true; notify(true); };
    const stop = () => { playing = false; notify(false); };
    video.addEventListener('playing', start);
    video.addEventListener('pause', stop);
    video.addEventListener('ended', stop);
    video.addEventListener('error', stop);
    video.addEventListener('emptied', stop);
    window.addEventListener('pagehide', stop);
    if (!video.paused && video.readyState >= 3) start();
    const heartbeat = setInterval(() => { if (playing) notify(true); }, 3000);
    return () => {
      clearInterval(heartbeat);
      video.removeEventListener('playing', start);
      video.removeEventListener('pause', stop);
      video.removeEventListener('ended', stop);
      video.removeEventListener('error', stop);
      video.removeEventListener('emptied', stop);
      window.removeEventListener('pagehide', stop);
      stop();
    };
}
