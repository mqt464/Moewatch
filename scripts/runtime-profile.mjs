import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';

// Controlled production-build profile. Run npm run build before this command.
const label = process.argv[2] || 'baseline';
assert.match(label, /^[a-z0-9-]+$/);
const format = process.argv[3] || 'mp4';
assert.ok(['mp4', 'hls'].includes(format));
const base = 'http://127.0.0.1:5174';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '5174', '--strictPort'], { env: { ...process.env, MOEWATCH_DISABLE_DISCORD: '1' }, stdio: 'ignore', windowsHide: true });
const browser = await chromium.launch();
const execute = promisify(execFile);
try {
  for (let attempt = 0; ; attempt++) {
    try { if ((await fetch(base)).ok) break; } catch {}
    assert.ok(attempt < 100, 'Production preview did not start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript(() => localStorage.setItem('moewatch-settings-v1', JSON.stringify({ autoNext: false })));
  const curated = JSON.parse(await readFile('src/curated.json', 'utf8'));
  const media = await readFile('tests/fixtures/player-flower.mp4');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://**/*', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#443344"/></svg>' }));
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    let json = {};
    if (path.endsWith('/shared-storage')) json = {};
    else if (path.endsWith('/account')) json = { user: null, configured: false };
    else if (path.endsWith('/discord/party')) json = { enabled: false, active: false, members: [], self: null, room: null, playback: null, loading: null };
    else if (path.endsWith('/downloads')) json = { downloads: [], location: '', canPickFolder: false, storage: { video: 0, artwork: 0, subtitles: 0, other: 0, total: 0, capacity: 0, free: 0 } };
    else if (path.endsWith('/catalog')) json = { anime: curated };
    else if (/\/anime\/\d+$/.test(path)) json = { anime: curated[0] };
    else if (path.endsWith('/availability')) json = { animeId: curated[0].id, providers: [{ provider: 'anikoto', status: 'available', episodes: Array.from({ length: 30 }, (_, i) => ({ id: String(i + 1), number: i + 1, kind: 'regular', audio: ['sub', 'dub'] })) }] };
    else if (path.endsWith('/servers')) json = { servers: [{ id: 'main', name: 'Main', audio: 'sub' }] };
    else if (path === '/api/v1/playback') json = { provider: 'anikoto', server: { id: 'main', name: 'Main' }, sources: [{ url: `/media/${format === 'hls' ? 'player-flower.m3u8' : 'fixture.mp4'}?episode=${route.request().postDataJSON().episode}`, type: format }], subtitles: [], attempts: [] };
    else if (path.includes('/skip-times/')) json = { status: 'unavailable' };
    else if (path.endsWith('/providers') || path.endsWith('/providers/health')) json = { providers: [] };
    else if (path.includes('/discussions')) json = { threads: [], posts: [], hasNextPage: false };
    return route.fulfill({ json });
  });
  await page.route('**/media/player-flower*', async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    assert.match(name, /^player-flower(?:-init\.mp4|-\d+\.m4s|\.m3u8)$/);
    await route.fulfill({ body: await readFile(`tests/fixtures/${name}`), contentType: name.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp4' });
  });
  await page.route('**/media/fixture.mp4*', route => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range || '');
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), media.length - 1) : media.length - 1;
    return route.fulfill({ status: range ? 206 : 200, contentType: 'video/mp4', headers: { 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1), ...(range ? { 'Content-Range': `bytes ${start}-${end}/${media.length}` } : {}) }, body: media.subarray(start, end + 1) });
  });
  const cdp = await page.context().newCDPSession(page);
  const browserCdp = await browser.newBrowserCDPSession();
  const browserPid = Number((await browserCdp.send('SystemInfo.getProcessInfo')).processInfo.find(item => item.type === 'browser').id);
  assert.ok(Number.isSafeInteger(browserPid));
  const processMemory = async () => {
    const command = `$all = Get-CimInstance Win32_Process; function Measure-Tree([int]$rootId) { $owned = [System.Collections.Generic.HashSet[int]]::new(); [void]$owned.Add($rootId); do { $changed = $false; foreach ($entry in $all) { if ($owned.Contains([int]$entry.ParentProcessId) -and $owned.Add([int]$entry.ProcessId)) { $changed = $true } } } while ($changed); $processes = @(Get-Process -Id @($owned) -ErrorAction SilentlyContinue); [pscustomobject]@{ processes = $processes.Count; privateMiB = ($processes | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB; workingSetMiB = ($processes | Measure-Object WorkingSet64 -Sum).Sum / 1MB } }; [pscustomobject]@{ browser = Measure-Tree ${browserPid}; server = Measure-Tree ${server.pid}; driver = Measure-Tree ${process.pid} } | ConvertTo-Json -Depth 4 -Compress`;
    const result = await execute('powershell.exe', ['-NoProfile', '-Command', command], { windowsHide: true });
    return JSON.parse(result.stdout.trim());
  };
  await cdp.send('Performance.enable');
  const rows = [];
  const episodeDurations = [];
  const sample = async scenario => {
    await cdp.send('HeapProfiler.collectGarbage');
    const before = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(metric => [metric.name, metric.value]));
    await page.waitForTimeout(2000);
    const after = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(metric => [metric.name, metric.value]));
    const dom = await cdp.send('Memory.getDOMCounters');
    const row = { scenario, jsHeapMiB: after.JSHeapUsedSize / 1048576, taskMilliseconds: (after.TaskDuration - before.TaskDuration) * 1000, ...dom, connectedElements: await page.locator('*').count(), processMemory: await processMemory() };
    rows.push(row);
    console.log(JSON.stringify(row));
  };
  const navigate = async path => {
    await page.evaluate(path => { history.pushState({}, '', path); dispatchEvent(new PopStateEvent('popstate')); }, path);
    await page.waitForTimeout(700);
    await page.locator('#main').waitFor();
    assert.equal(await page.getByText('Application error', { exact: true }).count(), 0);
  };
  await page.goto(base);
  await page.locator('#main').waitFor();
  await page.waitForTimeout(1500);
  await sample('home-idle');
  for (const path of ['/browse', '/list', '/calendar', '/library', '/settings/appearance', `/anime/${curated[0].id}`]) {
    await navigate(path);
    await sample(path);
  }
  for (let episode = 1; episode <= 20; episode++) {
    await navigate(`/watch/${curated[0].id}/${episode}`);
    const video = page.locator('.player-shell > video');
    await video.waitFor();
    await video.evaluate(async element => { element.muted = true; element.playbackRate = 1; await element.play(); });
    episodeDurations.push(await video.evaluate(element => element.duration));
    if (episode === 1) await sample(`playing-${format}`);
    await video.evaluate(element => { element.playbackRate = 4; });
    await page.waitForFunction(() => document.querySelector('.player-shell > video')?.ended);
    if ([1, 5, 10, 20].includes(episode)) await sample(`after-${episode}-complete-${format}-episodes`);
  }
  await navigate('/');
  await sample('home-after-playback');
  const settled = rows.find(row => row.scenario === `after-5-complete-${format}-episodes`);
  const last = rows.find(row => row.scenario === `after-20-complete-${format}-episodes`);
  assert.ok(settled && last);
  assert.ok(last.nodes <= settled.nodes + 1000, 'Episode changes retain DOM nodes');
  assert.ok(last.jsEventListeners <= settled.jsEventListeners + 20, 'Episode changes retain event listeners');
  assert.equal(await page.locator('.player-shell > video').count(), 0, 'Player unmounted on return home');
  assert.deepEqual(errors, [], 'No renderer errors during the profile');
  await mkdir('artifacts/performance', { recursive: true });
  await writeFile(`artifacts/performance/runtime-${label}.json`, JSON.stringify({ label, format, chromium: browser.version(), episodeDurations, conditions: 'Production build, 1440x1000, controlled curated catalog, small SVG artwork, 5-second fixture played fully at 4x except first playback sample, auto-next disabled to sample ended media, 20 SPA episode transitions; forced GC before each 2-second sample. JS heap excludes native decoder/GPU/OS memory. Browser RAM is a summed private/working-set snapshot of the isolated Chromium process tree, server is the Vite preview process tree. Driver includes both and the fixture controller and must not be added to the other groups.', rows, errors }, null, 2));
  console.log(`Saved artifacts/performance/runtime-${label}.json`);
} finally {
  await browser.close();
  server.kill();
}
