What this repo does: Moewatch serves catalog metadata and playback through a local server. This check assumes one desktop user and tests repeated metadata cache reads.

The AniList cache did not reproduce sustained heap growth. Its cache already has a 256-entry limit and expires stale entries when adding new results. No backend production change was justified by this test.

## Test

Run `node --expose-gc --import tsx scripts/benchmark-anilist-cache.mjs`. The script uses the actual AniListClient and a deterministic upstream response containing 262,164 bytes of JSON, delivered in 4 KiB chunks. It consumes every returned body, checks its length, and asserts that the upstream was called once. It records elapsed time and memory after garbage collection. Set `READS` to change the default 2,000 reads. A second argument selects a candidate module and a third saves the JSON result.

The recorded Node version was v26.13.0. These numbers describe a controlled server component test. They do not measure WebView, decoder, GPU, a real network, or the packaged Bun sidecar.

| Test | Reads | Time | Heap change after garbage collection |
| --- | ---: | ---: | ---: |
| Current cache | 2,000 | 493.7 ms | +159,648 bytes |
| Candidate storing completed text | 2,000 | 468.3 ms | +256,896 bytes |
| Current cache, longer run | 20,000 | 4,112.7 ms | -1,578,288 bytes |

The candidate was 5.2% faster in the verified short pair, but retained 60.9% more heap in that pair. These small timing and heap deltas varied between runs. The longer baseline did not show heap growth with read count. A single RSS or external-memory reading cannot establish a leak, because allocation and garbage collection timing affect those values.

## Decision

Keep the current cache. The candidate adds body reconstruction and changes when non-success response bodies are consumed. This test did not prove a reliable benefit that warrants that change. The production file remains unchanged.

[MDN documents that Response.clone tees a response body and can buffer unread data](https://developer.mozilla.org/en-US/docs/Web/API/Response/clone). That makes cloning worth checking, but it does not prove that this cache leaks. The completed-body candidate and verified result JSON files are local artifacts under `artifacts/performance/`. Only `anilist-baseline-verified.json`, `anilist-candidate-verified.json`, and `anilist-baseline-20k.json` support the table. Earlier exploratory result files are excluded because their candidate source identity was not verified. The benchmark now records the source SHA-256 to avoid that ambiguity.

Validation: all seven existing AniList cache tests pass on the unchanged production implementation. They cover shared requests, independent bodies, account isolation, rate limits, stale reads, mutations, cancellation, authentication failure, and invalidation during an in-flight read.

Not checked: Bun-specific stream retention, real AniList response-size distribution, and a full desktop playback soak. This result rules out this particular reproduction on the tested Node runtime. It does not rule out the reported multi-gigabyte growth elsewhere.
