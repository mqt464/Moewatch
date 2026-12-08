// Opt-in live validation: node --import tsx scripts/probe-direct-hls.mts [--download] [--provider=anizone|kickassanime]
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { anizone } from '../server/providers/anizone';
import { kickassanime } from '../server/providers/kickassanime';
import { createMediaProxy } from '../server/infrastructure/media';
import { saveMedia } from '../server/download-media';

const folder = await mkdtemp(join(tmpdir(), 'moewatch-provider-validation-'));
const proxy = createMediaProxy();
const files = new Map<string, { path: string; type: string }>();
const hlsScript = await readFile('node_modules/hls.js/dist/hls.min.js');
const server = createServer(async (req, res) => {
  const controller = new AbortController();
  res.on('close', () => controller.abort());
  try {
    const path = new URL(req.url || '/', 'http://localhost').pathname;
    if (path.startsWith('/media/')) { await proxy.handle(path.slice(7), 'GET', req.headers.range, res, AbortSignal.any([controller.signal, AbortSignal.timeout(30000)])); return; }
    if (path === '/hls.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(hlsScript); return; }
    const file = files.get(path);
    if (file) { res.writeHead(200, { 'Content-Type': file.type }).end(await readFile(file.path)); return; }
    res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><video muted controls></video><script src="/hls.js"></script>');
  } catch (error) {
    if (!res.headersSent) res.writeHead(502).end('Validation source unavailable'); else res.destroy();
    if (!controller.signal.aborted) console.error('Validation HTTP failure', error instanceof Error ? error.message : 'Unknown');
  }
});
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
assert(address && typeof address !== 'string');
const base = `http://127.0.0.1:${address.port}`;
const browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const results: object[] = [];
async function verify(url: string, audio: 'ja' | 'en', offline: boolean) {
  const page = await browser.newPage();
  if (offline) await page.route('**/*', route => route.request().url().startsWith(base + '/') && !route.request().url().includes('/media/') ? route.continue() : route.abort());
  try {
    await page.goto(base);
    await page.evaluate(source => {
      const state = window as unknown as { hls: { loadSource(url: string): void; attachMedia(video: HTMLVideoElement): void; on(event: string, fn: (event: string, data: { fatal: boolean; details: string }) => void): void }; Hls: new () => typeof state.hls; fatal: string[] };
      state.fatal = [];
      state.hls = new state.Hls();
      state.hls.on('hlsError', (_event, data) => { if (data.fatal) state.fatal.push(data.details); });
      const video = document.querySelector('video')!;
      state.hls.attachMedia(video); state.hls.loadSource(source);
      void video.play().catch(() => {});
    }, url);
    await page.waitForFunction(() => { const v = document.querySelector('video')!; return v.currentTime > 2 && v.videoWidth > 0; }, undefined, { timeout: 90000 });
    for (const position of [300, 1000]) {
      await page.locator('video').evaluate((video, time) => { video.currentTime = time; void video.play(); }, position);
      await page.waitForFunction(time => { const v = document.querySelector('video')!; return v.currentTime > time + 2 && !v.seeking && v.readyState >= 2; }, position, { timeout: 60000 });
    }
    const state = await page.evaluate(() => {
      const v = document.querySelector('video')!;
      const state = window as unknown as { fatal: string[]; hls: { audioTracks: { lang: string; name: string }[] } };
      return { width: v.videoWidth, height: v.videoHeight, frames: v.getVideoPlaybackQuality().totalVideoFrames, time: v.currentTime, audio: state.hls.audioTracks.map(t => ({ language: t.lang, name: t.name })), fatal: state.fatal };
    });
    assert.equal(state.fatal.length, 0);
    assert.equal(state.audio.length, 1);
    assert.match(state.audio[0].language, audio === 'ja' ? /^(ja|jpn|Japanese)$/i : /^(en|eng|English)$/i);
    assert.doesNotMatch(state.audio[0].name, /commentary/i);
    return state;
  } finally { await page.close(); }
}
try {
  for (const provider of [anizone, kickassanime].filter(p => !process.argv.some(arg => arg.startsWith('--provider=')) || process.argv.includes(`--provider=${p.id}`))) {
    const signal = AbortSignal.timeout(15 * 60000);
    const match = await provider.match({ id: 1, title: 'Cowboy Bebop', romaji: 'Cowboy Bebop', year: 1998, format: 'TV', episodes: 26 }, signal);
    assert.equal(match.status, 'matched');
    if (match.status !== 'matched') throw Error('Title not matched');
    const episodes = await provider.episodes(match.title.id, signal);
    const ep = episodes.find(e => e.number === 1); assert(ep);
    const servers = await provider.servers(ep.id, signal);
    for (const audio of ['sub', 'dub'] as const) {
      const selected = servers.find(s => s.audio === audio); assert(selected);
      const playback = await provider.resolve(selected.id, signal);
      const source = playback.sources[0]; assert.equal(source.type, 'hls');
      const url = await proxy.issue(source.url, playback.headers, playback.expiresAt, { hls: true, audioLanguage: playback.audioLanguage });
      const online = await verify(base + url, audio === 'sub' ? 'ja' : 'en', false);
      for (const track of playback.subtitles) {
        const token = await proxy.issue(track.url, playback.headers);
        const response = await fetch(base + token); assert.equal(response.status, 200);
        const text = await response.text(); assert.match(text, track.format === 'ass' ? /\[Script Info\]/ : /WEBVTT/);
      }
      console.log(JSON.stringify({ provider: provider.id, audio, phase: 'online', playback: online, captions: playback.subtitles.length }));
      let downloaded: object | undefined;
      if (process.argv.includes('--download')) {
        const name = `${provider.id}-${audio}`, directory = join(folder, name);
        const saved = await saveMedia({ url, directory, quality: 480, signal, read: proxy.read });
        for (const file of saved.files) {
          if (file.name.endsWith('.m3u8')) assert.doesNotMatch(await readFile(join(directory, file.name), 'utf8'), /https?:|\/media\//);
          files.set(`/offline/${name}/${file.name}`, { path: join(directory, file.name), type: file.type });
        }
        const offline = await verify(`${base}/offline/${name}/${saved.entry}`, audio === 'sub' ? 'ja' : 'en', true);
        downloaded = { bytes: saved.files.reduce((sum, f) => sum + f.bytes, 0), files: saved.files.length, offline };
        console.log(JSON.stringify({ provider: provider.id, audio, phase: 'offline', ...downloaded }));
      }
      results.push({ provider: provider.id, audio, episodes: episodes.length, online, downloaded });
      await writeFile(`work/${provider.id}-live-results.json`, JSON.stringify(results.filter((entry: { provider?: string }) => entry.provider === provider.id), null, 2));
    }
  }
  await writeFile('work/new-providers-live-results.json', JSON.stringify(results, null, 2));
} finally {
  await browser.close(); proxy.close(); server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
  await rm(folder, { recursive: true, force: true });
}
