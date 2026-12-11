# Performance audit

Moewatch is a local anime catalog, player and download manager. This audit assumes one desktop user, with optional shared storage and watchparty clients. Existing uncommitted work was preserved.

## Implemented fix

Shared storage queued a promise and the full serialized value for every write. A stalled upload retained all later snapshots. Playback saves can therefore retain many copies of a large library while the host is unavailable. Poll callbacks also waited on the same queue without a limit.

`src/sharedStorage.ts` now keeps the latest pending value for each storage key and one active upload operation. Uploads and polls have a three-second deadline, matching the initial connection deadline. Only one poll runs at a time. Failed writes remain pending for retry. Local storage still updates synchronously, device audio remains local, and successful synchronization ends with the latest value. Intermediate superseded snapshots are no longer all uploaded.

## Measured comparison

Three Node processes per version ran the actual shared-storage module. The first upload was held while 1,000 different 100 KB library values were written. Each run forced garbage collection before measuring retained heap, released the upload, and checked that the final remote progress value was 1,000. Numbers below are medians. MB means 1,000,000 bytes.

| Controlled stalled-upload test | Before | After | Reduction |
| --- | ---: | ---: | ---: |
| Retained JavaScript heap added by queued writes | 100.544 MB | 0.225 MB | 99.78% |
| Upload requests to reach final saved value | 1,001 | 2 | 99.80% |
| Update and drain time, including measurement GC | 267.86 ms | 74.48 ms | 72.19% |

This is a component stress test, not a claim that total Moewatch RAM fell by 99.78%. Normal connected playback with a small library will benefit much less. The timing includes garbage collection and is not a playback startup measurement.

Run `node --expose-gc --import tsx scripts/shared-storage-benchmark.mts` to verify the bounded queue. The script accepts an optional module path for comparison against a saved earlier module. Raw results are in `artifacts/performance/shared-storage.json`; the earlier source is saved locally as `artifacts/performance/sharedStorage-before.ts`. That snapshot retains its original import paths, so copy it into `src` under a temporary name to rerun the old version.

Regression tests cover updates arriving during a stalled upload, failure and retry, overlapping polls, final-value preservation, and device-specific audio. The benchmark also asserts that at most two uploads drain its burst.

## Runtime and backend measurements

See [runtime profiling](performance-runtime.md) for page, playback and episode-transition results. See [backend profiling](backend-performance.md) for the AniList cache experiment. The cache candidate was rejected because the measurements did not establish a worthwhile benefit.

One read-only observation of the installed app's process tree recorded 426,881,024 private bytes and 211,828,736 working-set bytes across the host, server, Discord bridge and consoles. No Moewatch WebView process existed in that observed tree. This is a background/tray observation with unknown uptime, not an active playback baseline. Other running WebViews belonged to Windows Search and Epic Games and were excluded. The installed app is a different build from the current source. Raw data is in `artifacts/performance/installed-observation.json`.

Private bytes measure private committed memory; working set measures resident pages and can include shared pages. JavaScript heap measurements exclude native video buffers, image decoding and GPU allocations. These quantities must not be combined into a single improvement percentage.

## Research and decisions

- [Microsoft's WebView2 performance guidance](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance) describes the separate browser, renderer and GPU processes. Total resource measurements must include the relevant process tree. Its low-memory setting for inactive views can discard caches or swap memory. No such switch was added because preserving responsiveness is part of this task.
- [HLS.js documentation](https://github.com/video-dev/hls.js/blob/master/docs/API.md) distinguishes forward buffering from retained played media. The main player already uses a 30-second back buffer and destroys its HLS instance on cleanup. The scrub preview has smaller buffers and cleanup. Reducing these values without representative slow-network playback tests would trade memory for seeking or buffering behavior, so they remain unchanged.
- [MDN's Response.clone documentation](https://developer.mozilla.org/en-US/docs/Web/API/Response/clone) explains that unread response branches can buffer data. That justified testing the metadata cache, but did not prove it leaks. The experiment did not justify replacing it.
- No performance settings tab was added. The confirmed queue issue is a bug that should be fixed for everyone. No optional control demonstrated a useful gain without changing playback or responsiveness.
- The server media path streams binary data with backpressure. Playlist buffering is capped at 2 MiB, media tokens are capped at 16,384, DNS cache at 256 entries, and provider metadata caches have limits. These bounds do not prove there are no leaks in the native runtime or upstream browser.

## Code cleanup

The [dead-code inventory](dead-code-audit.md) records confirmed deletions, retained candidates and checks. No dependency was proved unused. The pure resume helper moved into the existing watch-session module so Node tests no longer initialize browser preferences.

## Validation

- `npm test`: 259 tests, 257 passed, two opt-in tests skipped, zero failures.
- `npm run build`: passed. Vite still reports large bundle chunks; this audit did not change loading behavior to split them.
- `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`: passed.
- Relay TypeScript unused-code check and seven relay tests: passed.
- Four website tests: passed.
- `npx playwright test tests/player.spec.ts --grep 'shared preference updates do not restart' --workers=1`: both MP4 and HLS cases passed.
- Shared-storage regression tests and the final bounded-queue benchmark: passed.

## Remaining limits

The reported 2–6 GB growth has not been reproduced. Controlled short MP4/HLS fixtures cannot rule out growth during hours of high-resolution live-provider playback in packaged WebView2 and Bun. A packaged-app soak with the same source, player quality, subtitles, provider and hardware is still required to attribute that symptom. No blanket RAM reduction or absence of leaks is claimed.

