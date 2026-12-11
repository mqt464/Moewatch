import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, writeFile, appendFile, access } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const directory = 'artifacts/performance/rezero-soak';
const execute = promisify(execFile);
await mkdir(directory, { recursive: true });
const base = 'http://127.0.0.1:5174';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '5174', '--strictPort'], {
  env: { ...process.env, MOEWATCH_DISABLE_DISCORD: '1' }, stdio: 'ignore', windowsHide: true,
});
let browser;
let deadline;
const state = { pid: process.pid, serverPid: server.pid, status: 'starting', title: 'Re:ZERO season 1', animeId: 21355, maxMinutes: 120, checkEveryMinutes: 20, runtime: 'production frontend in isolated Playwright Chromium and Vite preview API, not installed WebView2/Bun', checkpoints: [] };
const save = () => writeFile(`${directory}/state.json`, JSON.stringify(state, null, 2));
await save();
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base)).ok) break; } catch {}
    assert.ok(i < 100, 'Production preview failed to start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ headless: true });
  const browserCdp = await browser.newBrowserCDPSession();
  const info = await browserCdp.send('SystemInfo.getProcessInfo');
  const root = info.processInfo.find(item => item.type === 'browser');
  assert.ok(root, 'Browser PID must be known for isolated memory recording');
  state.browserPid = root.id;
  state.chromium = browser.version();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.addInitScript(() => {
    localStorage.setItem('moewatch-settings-v1', JSON.stringify({ autoNext: true, muted: true, discordRpc: false, resumePlayback: false }));
  });
  page.on('response', response => {
    if (new URL(response.url()).pathname !== '/api/v1/playback' || !response.ok()) return;
    void response.json().then(data => {
      state.selection = { provider: data.provider, server: data.server?.name, sources: data.sources?.map(source => ({ type: source.type, quality: source.quality })) };
    }).catch(() => {});
  });
  page.on('pageerror', error => { state.lastRendererError = error.name; });
  await page.goto(`${base}/watch/21355/1`);
  const video = page.locator('.player-shell > video');
  await video.waitFor({ timeout: 180000 });
  await page.waitForFunction(() => document.querySelector('.player-shell > video')?.readyState >= 2, undefined, { timeout: 180000 });
  await video.evaluate(async element => { element.muted = true; element.playbackRate = 1; await element.play(); });
  await page.waitForFunction(() => document.querySelector('.player-shell > video')?.currentTime > 2);
  const started = Date.now();
  state.startedAt = new Date(started).toISOString();
  state.deadlineAt = new Date(started + 120 * 60000).toISOString();
  state.status = 'playing';
  deadline = setTimeout(() => { state.stopReason = 'two-hour limit'; void browser.close(); server.kill(); }, 120 * 60000);
  const processMemory = async () => {
    const command = `$all=Get-CimInstance Win32_Process; function Measure-Tree([int]$rootId) { $owned=[System.Collections.Generic.HashSet[int]]::new(); [void]$owned.Add($rootId); do { $changed=$false; foreach($entry in $all) { if($owned.Contains([int]$entry.ParentProcessId) -and $owned.Add([int]$entry.ProcessId)) { $changed=$true } } } while($changed); $p=@(Get-Process -Id @($owned) -ErrorAction SilentlyContinue); [pscustomobject]@{ count=$p.Count; privateMiB=($p|Measure-Object PrivateMemorySize64 -Sum).Sum/1MB; workingSetMiB=($p|Measure-Object WorkingSet64 -Sum).Sum/1MB; cpuSeconds=($p|Measure-Object CPU -Sum).Sum } }; [pscustomobject]@{browser=Measure-Tree ${root.id};server=Measure-Tree ${server.pid}} | ConvertTo-Json -Depth 4 -Compress`;
    return JSON.parse((await execute('powershell.exe', ['-NoProfile', '-Command', command], { windowsHide: true, timeout: 20000 })).stdout);
  };
  let nextCheckpoint = 0;
  while (Date.now() - started < 120 * 60000) {
    try { await access(`${directory}/stop`); state.stopReason = 'operator requested stop'; break; } catch {}
    const minutes = (Date.now() - started) / 60000;
    const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(item => [item.name, item.value]));
    const media = await page.evaluate(() => {
      const v = document.querySelector('.player-shell > video');
      if (!v) return null;
      const q = v.getVideoPlaybackQuality();
      return { time: v.currentTime, duration: v.duration, paused: v.paused, ended: v.ended, readyState: v.readyState, rate: v.playbackRate, width: v.videoWidth, height: v.videoHeight, buffered: Array.from({ length: v.buffered.length }, (_, i) => [v.buffered.start(i), v.buffered.end(i)]), totalFrames: q.totalVideoFrames, droppedFrames: q.droppedVideoFrames, mediaError: v.error?.code };
    });
    const row = { at: new Date().toISOString(), minutes, path: new URL(page.url()).pathname, media, jsHeapMiB: metrics.JSHeapUsedSize / 1048576, dom: await cdp.send('Memory.getDOMCounters'), memory: await processMemory(), selection: state.selection };
    if (minutes >= nextCheckpoint) {
      await cdp.send('HeapProfiler.collectGarbage');
      const collected = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(item => [item.name, item.value]));
      row.afterGcHeapMiB = collected.JSHeapUsedSize / 1048576;
      state.checkpoints.push(row);
      nextCheckpoint += 20;
      // A trusted check-in key counts as viewer activity without toggling playback.
      if (media) { await video.focus(); await page.keyboard.press('Shift'); }
    }
    await appendFile(`${directory}/samples.jsonl`, JSON.stringify(row) + '\n');
    state.latest = row;
    state.status = media && !media.paused && media.readyState >= 3 ? 'playing' : 'needs-attention';
    await save();
    console.log(JSON.stringify(row));
    await new Promise(resolve => setTimeout(resolve, 60000));
  }
  state.stopReason ??= 'two-hour limit';
} catch (error) {
  state.stopReason ??= `${error.name}: ${error.message}`;
  state.failed = !state.startedAt || !state.stopReason.includes('two-hour');
} finally {
  clearTimeout(deadline);
  await browser?.close();
  server.kill();
  state.status = state.failed ? 'failed' : 'stopped';
  state.finishedAt = new Date().toISOString();
  await save();
}
