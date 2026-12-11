# Re:Zero playback soak results

## Verdict

This run did not reproduce sustained memory growth or the reported 2–6 GB usage. Browser private memory fluctuated between 535.0 and 680.1 MiB and ended at 575.0 MiB. The post-collection JavaScript heap settled around 8.3 MiB at later checkpoints. These results do not rule out a leak in installed WebView2, packaged Bun, another provider, or another usage pattern.

## Duration and playback

- Started at 2026-12-10 13:30:37 UTC, or 2026-12-11 00:30:37 Sydney time.
- The resource shutdown timer was set for 15:30:37 UTC, two hours after playback started. Final bookkeeping completed at 15:31:01 UTC after the sampling loop woke. No new test was started.
- Re:Zero season 1, AniList ID 21355, episodes 1 through 3, played through real ReAnime HD-1 HLS sources at 1920 × 1080 and normal speed.
- Episode 1 was about 49:10. Episodes 2 and 3 were about 24:25 each. Total video timeline was about 98 minutes. The first memory sample was taken about two seconds into episode 1.
- Auto-next advanced twice. Episode 3 reached its actual ended state, but episode 4 did not start. The first ended sample was at 98.97 elapsed minutes. The app's three-episode viewer check is consistent with this behavior, but the dialog was not directly inspected in the test browser.
- The remaining roughly 22 minutes were idle observations. This was not two hours of continuous playback.
- The script attempted trusted Shift-key activity at check-ins. That did not prevent the viewer check. The test did not confirm that keyboard focus reached the player's activity listener. A future soak needs a verified way to acknowledge the normal viewer prompt.
- All sampled dropped-frame counters were zero. The logs showed no recorded renderer error. No application code or user setting was changed during the scheduled checks.

## Measurements

Memory values below are MiB. Browser and server are separate process trees and exclude the test controller. Working set is summed across processes and can count shared pages more than once; it is not unique physical RAM. Private memory is private committed memory. Neither is interchangeable with JavaScript heap.

Samples were recorded approximately once per minute, with 118 rows. Sampling takes time, so the nominal 20-minute checkpoints drift slightly. Garbage collection was explicitly requested at those checkpoints. There was no final garbage-collection sample at minute 120 because the shutdown timer closed the browser first.

| Elapsed minutes | Episode | Browser private | Browser working set | Server private | Server working set | JS heap after GC | DOM nodes | Listeners before GC |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.00 | 1 | 663.6 | 928.6 | 244.4 | 190.4 | 7.07 | 612 | 369 |
| 20.41 | 1 | 573.5 | 1296.8 | 182.9 | 133.1 | 8.12 | 609 | 572 |
| 40.82 | 1 | 556.0 | 1290.3 | 182.9 | 133.6 | 8.56 | 609 | 520 |
| 60.20 | 2 | 574.8 | 1310.8 | 185.3 | 135.5 | 8.32 | 606 | 612 |
| 80.61 | 3 | 608.1 | 1347.7 | 190.1 | 137.4 | 8.35 | 606 | 610 |
| 101.02 | 3 ended | 574.6 | 1089.3 | 186.4 | 137.0 | 8.33 | 617 | 517 |
| 119.38 | 3 ended | 575.0 | 811.3 | 186.5 | 137.0 | Not sampled | 617 | 757 |

The last two rows are idle. Listener and DOM counters are taken before the explicit collection request, whereas the heap column is measured after it.

## Episode transitions and retention

Episode 2 started by the 50.00-minute sample. Browser private memory reached 674.6 MiB, then fell to 574.8 MiB at the 60.20-minute checkpoint. Episode 3 started by 74.49 minutes. Browser private memory reached 680.1 MiB, then fell to 608.1 MiB at 80.61 minutes and approximately 565–567 MiB near the episode's end.

DOM counters stayed near 606–620 during ordinary samples. Listener counts sometimes rose into the thousands but later fell to hundreds; the later checkpoints did not show an accumulating episode-by-episode count. The 80-minute and 101-minute post-collection heaps were 8.35 and 8.33 MiB.

Played media was evicted while playback progressed. At 40.82 minutes, the episode-1 buffer began at 2429.5 seconds while playback was at 2451.1 seconds. At 80.61 minutes, the episode-3 buffer began at 380.0 seconds while playback was at 402.2 seconds. Near the end, the final buffered portion remained attached to the ended video; the test did not navigate away to test release of that final source.

The server's private memory ranged from 178.4 to 244.4 MiB. It ended at 186.5 MiB. It did not show sustained large growth across the episode changes.

## Scope and limits

This used the production frontend in isolated headless Chromium 159.0.8154.6 with the local Vite preview API. It did not use the installed WebView2 host or packaged Bun sidecar. It used real network media, not the earlier short fixtures.

Explicit garbage collection every 20 minutes changes normal collection timing. There were only two episode transitions, no authenticated account, and no deliberate browsing or download activity during playback. Native GPU ownership and driver allocations were not separately attributed. The observations cannot establish that every app workflow is leak-free.

The test controller, preview-server root, browser root, and their immediate descendants were absent when checked after shutdown. Port 5174 had no listener. The recurring scheduled task was disabled. Unrelated processes were left alone.

## Artifacts

- `artifacts/performance/rezero-soak/state.json`: timestamps, final state, checkpoint records and selected provider.
- `artifacts/performance/rezero-soak/samples.jsonl`: all 118 resource and media samples.
- `artifacts/performance/rezero-soak-output.log` and `rezero-soak-error.log`: process logs.
- `scripts/playback-soak.mjs`: the test script.

