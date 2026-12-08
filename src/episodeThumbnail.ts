import type { Preferences } from './preferences';

export function episodeThumbnailUrl(animeId: number, episode: number, preferences: Pick<Preferences, 'provider' | 'audio' | 'providerOrder'>) {
  const query = new URLSearchParams({ provider: preferences.provider, audio: preferences.audio, providerOrder: preferences.providerOrder.join(',') });
  return `/api/v1/anime/${animeId}/episodes/${episode}/thumbnail?${query}`;
}

const frameKey = 'moewatch-resume-frames-v1';
type Frame = { animeId: number; episode: number; time: number; image: string };
function frames(): Frame[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(frameKey) || '[]');
    return Array.isArray(value) ? value.filter((item): item is Frame => item && Number.isSafeInteger(item.animeId) && Number.isSafeInteger(item.episode) && Number.isFinite(item.time) && typeof item.image === 'string' && item.image.startsWith('data:image/jpeg;base64,') && item.image.length < 100000) : [];
  } catch { return []; }
}

export function resumeFrame(animeId: number, episode: number, time: number): string | undefined {
  return frames().find(frame => frame.animeId === animeId && frame.episode === episode && Math.abs(frame.time - time) < 2)?.image;
}

export function captureResumeFrame(animeId: number, episode: number, video: HTMLVideoElement) {
  if (video.readyState < 2 || video.seeking || !video.videoWidth || !video.videoHeight) return;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = Math.max(1, Math.round(320 * video.videoHeight / video.videoWidth));
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL('image/jpeg', 0.65);
    if (!image.startsWith('data:image/jpeg;base64,') || image.length >= 100000) return;
    const frame = { animeId, episode, time: video.currentTime, image };
    localStorage.setItem(frameKey, JSON.stringify([frame, ...frames().filter(item => item.animeId !== animeId)].slice(0, 30)));
  } catch { /* Artwork is optional when storage is full or the source blocks canvas capture. */ }
}
