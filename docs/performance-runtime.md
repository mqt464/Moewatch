# Runtime performance audit

The controlled browser tests covered idle pages, MP4 playback, HLS playback, 20 completed media sources per format, and navigation back to Discover. They did not reproduce the reported 2 to 6 GB desktop session. These results do not establish that a long-session leak is absent.

## Reproduce

On Windows with Node, dependencies and Playwright Chromium installed:

```powershell
npm run build
node scripts/runtime-profile.mjs current-mp4 mp4
node scripts/runtime-profile.mjs current-hls hls
```

Port 5174 must be free. The script starts and stops a Vite production preview on that port and an isolated headless Chromium browser. It leaves the user's installed Moewatch and browser sessions alone. Results are written to `artifacts/performance/runtime-<label>.json`. Artifacts are ignored by Git.

The test uses the app's curated catalog and real local video fixtures. External artwork is replaced with a small SVG to remove network variability. The guest account, empty downloads and empty calendar come from controlled API responses. Episode sources have distinct URLs and navigate through the app without a page reload. Auto-next is disabled in this test's isolated settings so completed-source measurements do not race the countdown.

Each MP4 source lasts 5.055 seconds. All 20 play to their real `ended` event, normally at 4x speed. This is 101.1 seconds of media timeline, not 20 full anime episodes. The first source includes a normal-speed playback sample. HLS uses the existing five-segment fixture and the same transition test. Its reported duration is 5.122333 seconds per source, totaling 102.44666 seconds. These tests exercise disposal and repeated source setup. They cannot replace an hours-long production stream test.

## Measurement definitions

- Browser private memory is the sum of private bytes in the isolated Chromium process tree. It includes native media and browser allocations, not only JavaScript.
- Working set is the sum of resident memory in that tree. Shared pages can be counted more than once across processes. It changes with system memory pressure, so it is not a measure of unique physical RAM.
- Server memory is the Vite preview process tree. This includes development tool overhead and is not the installed Bun sidecar's memory use.
- Driver memory includes the browser, server and Playwright controller. Do not add it to those groups.
- JavaScript heap is sampled after a forced collection followed by a two-second observation window. Allocations during that window are included. This is a diagnostic test, not normal app operation.
- Renderer task time is CPU task duration during that window, in milliseconds. It excludes GPU work and other processes.
- DOM counters include detached or transient browser nodes. `connectedElements` separately counts elements actually attached to the current document.

## Findings

These are current-source observations, not before-and-after savings. The API fixtures return promptly, so they do not exercise the shared-storage failure that was fixed in this audit. Chromium was 159.0.8154.6. Numbers are MiB and are rounded to two decimal places. Browser totals exclude the separately measured preview server and test controller.

| Scenario | Browser private | Browser working set | Renderer JS heap |
| --- | ---: | ---: | ---: |
| Discover idle, HLS run | 210.66 | 733.96 | 6.18 |
| Browse | 205.27 | 664.98 | 5.66 |
| Empty list | 205.17 | 608.68 | 5.37 |
| Empty calendar | 206.36 | 595.38 | 5.48 |
| Empty download library | 206.11 | 595.34 | 5.47 |
| Appearance settings | 207.93 | 606.11 | 5.72 |
| Series details | 213.09 | 638.50 | 6.38 |
| MP4 playing, separate run | 261.07 | 567.04 | 6.88 |
| HLS playing | 239.70 | 758.70 | 8.21 |
| After 20 completed MP4 sources | 271.57 | 676.00 | 7.38 |
| After 20 completed HLS sources | 235.33 | 738.97 | 9.72 |
| Discover after HLS playback | 255.57 | 796.81 | 11.21 |

The difference in working set between separate runs illustrates why a before-and-after claim needs matched conditions and repeated trials. These page observations are not such a comparison.

The MP4 transition test kept DOM counters at 79,663 nodes after sources 1, 5, 10 and 20. Connected elements stayed at 110. Event listeners were 550, 560, 560 and 560. JavaScript heap grew from 6.61 MiB to 7.38 MiB. Browser private memory fluctuated between 255.20 and 271.57 MiB at those checkpoints. Stable node and listener counts support correct disposal in this short fixture test. The remaining growth requires a longer native-memory recording before assigning a cause.

The HLS test kept DOM counters at 79,664 and connected elements at 110 at all four checkpoints. Event listeners were 572, 582, 582 and 582. JavaScript heap was 7.95, 8.81, 9.42 and 9.72 MiB. Browser private memory was 239.70, 245.01, 234.45 and 235.33 MiB. The script's repeated-source node and listener checks passed, and the player unmounted on return to Discover. No renderer errors occurred in either run.

`Player.tsx` already destroys each HLS instance, cancels frame callbacks, removes its media source and calls `video.load()` during cleanup. It already sets `backBufferLength: 30`. `ScrubPreview.tsx` also destroys its separate HLS instance and clears its source on unmount. No buffer or decoder setting was changed. Reducing buffers could change seek behavior or resilience to slow connections without fixing the reported cause.

The installed Skullet package clones and serializes DOM trees to remember loading shapes. Its persisted shape cache has limits of 50 entries and 20,000 characters per entry. Its separate in-memory shape map has no explicit limit. Most Moewatch skeletons use fixed IDs, including `series` and `watch`, so episode navigation reuses their entries. Large DOM counters cannot on their own prove that this cache retains native nodes. No dependency code or loading behavior was changed without that evidence.

The frontend catalog map also has no eviction. Eviction would affect immediate cached-title lookup. It was left unchanged because this audit did not measure it as the cause of the reported multi-gigabyte usage.

No performance settings tab was added. A switch that lowers buffers or purges caches would introduce a user-visible tradeoff. The confirmed shared-storage backlog fix can operate automatically without one.

## Sources

[Microsoft's WebView2 performance guidance](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance) explains browser process costs and recommends measuring process memory and using traces for diagnosis. Its inactive-WebView memory target is a tradeoff that can discard cached data; this audit did not add it to the active player.

[The HLS.js API documentation](https://github.com/video-dev/hls.js/blob/master/docs/API.md) describes the interaction between time and byte buffer limits. A byte setting alone is not a strict total browser-memory cap. Moewatch already bounds its played back buffer.

## Not checked

Authenticated AniList sessions, a populated download library, third-party artwork sizes, arbitrary provider streams, GPU memory ownership, and hours of playback in the installed WebView2 build were not reproduced by this controlled browser test. The headless Chromium process totals cannot be presented as before-and-after installed-app RAM savings.
