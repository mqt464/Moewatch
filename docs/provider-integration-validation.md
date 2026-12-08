# AniZone and KickAssAnime integration

Implemented December 8, 2026. Both providers are enabled in the existing registry and use direct HTTP. Neither needs a browser, account, CAPTCHA or a new production dependency.

## Behavior

Both providers participate in title matching, availability, automatic provider order, manual provider/server selection, sub/dub selection, the media proxy and downloads. Saved preferences gain the two provider IDs without changing the existing order. Provider names and icons appear in settings and player menus.

AniZone parses embedded JSON without executing site scripts. It follows the site's signed Livewire cursor requests with a fresh CSRF token, snapshot and session cookies. This retrieves the full episode list instead of stopping at 24 episodes. It supports the default release and its verified seiryuu.vid-cdn.xyz HLS and subtitle assets. Other release selections are not advertised. Catalogue audio remains unknown until the HLS master confirms it.

KickAssAnime uses its search and title/episode APIs, preserves language-specific episode routes and follows every declared episode page. It parses literal Astro player props without evaluating scripts. The verified krussdomi HLS player is supported. Other player protocols are skipped. The HLS master, rather than the separate English episode's server list, confirms available audio. Both Referer and Origin reach the segment CDN and downloads. The source and caption URLs have explicit host restrictions.

HLS preparation selects one original audio rendition per group, removes commentary and fails when the requested language is missing. The common media proxy still rewrites playlists, external audio, AES keys and subtitles into opaque local URLs with public DNS validation. Download retries now honor bounded Retry-After values. HTTP 429 without a usable hint waits at least 30 seconds instead of retrying the CDN after 250 milliseconds. Cancellation interrupts that wait. Retry counts remain bounded.

## Validation

The production TypeScript/Vite build passed. A Windows Bun sidecar compiled successfully. The sidecar was copied to a temporary directory outside the repository and run with isolated application data.

- 228 unit/server tests passed. Two existing opt-in tests were skipped.
- 99 browser tests passed across providers, provider ordering, downloads and player behavior. These include the two new provider choices, icon loading, preference retention, manual dub requests, recovery, subtitles, accessibility and mobile/fullscreen regressions.
- Provider tests cover malformed IDs and embedded JSON, unsafe URLs, missing audio, fresh resolution, repeated pagination cursors, cancellation, episode pagination, original audio selection and rate-limit backoff.
- Both providers returned all 220 Naruto episodes. Both returned 28 Frieren episodes and resolved episode 1 sub and dub with captions.
- Cowboy Bebop episode 1 decoded and advanced through the real media proxy for each provider and audio selection. Live seeks to 300 and 1,000 seconds resumed playback with decoded video and one matching audio rendition. No fatal HLS error was recorded in successful samples.
- Every advertised caption in the Cowboy Bebop samples returned valid ASS or WebVTT content through the proxy.

| Provider | Audio | Complete saved media bytes | Offline video |
| --- | --- | ---: | --- |
| AniZone | Sub | 113,901,767 | 483 by 360 |
| AniZone | Dub | 113,793,335 | 483 by 360 |
| KickAssAnime | Sub | 168,947,760 | 641 by 478 |
| KickAssAnime | Dub | 168,922,190 | 641 by 478 |

The full downloads used the existing saveMedia code at a 480p preference. The saved entry manifests and child manifests contained local references only. All four copies decoded, advanced and sought to 300 and 1,000 seconds with streaming requests blocked. Temporary media was deleted after validation. Live online samples reached 1448 by 1080 on AniZone and 1920 by 1432 on KickAssAnime. These are source resolutions, not transcoding targets.

The compiled sidecar's playback endpoint returned successful proxied HLS and captions for both providers and both audio choices. The real React player served by that sidecar also decoded and sought to 300 seconds for each explicitly selected provider. The test asserts the playback response provider so shared preference hydration cannot silently test the previous provider.

The first long KickAssAnime download run reached a CDN HTTP 429. That failure prompted the retry backoff change. The final full sub and dub downloads completed with the updated code. Normal background HLS requests aborted when the test page closed were not fatal player errors.

## Reproduce and limits

Run `npm test`, `npm run build`, and `npx playwright test tests/providers.spec.ts tests/provider-order.spec.ts tests/downloads.spec.ts tests/player.spec.ts`.

The opt-in live probe is `node --import tsx scripts/probe-direct-hls.mts --download`. Use `--provider=anizone` or `--provider=kickassanime` to restrict it. It uses Chromium only as a validation player. Production provider requests remain direct HTTP. The probe downloads complete episodes into a temporary directory and deletes them in its cleanup. Live probes consume upstream bandwidth and can encounter rate limits.

Logs and diagnostics are under the ignored work directory, including new-providers-unit.log, new-providers-browser-all-final.log, new-providers-build-final.log, new-providers-second-title.log, new-providers-live.log, kickassanime-live-final.log and new-providers-sidecar-final.log. Signed media URLs and AES key values are excluded from these reports.

This validates the sampled titles and flows. It does not prove every title or future upstream behavior. AniZone supports its default release; KickAssAnime supports its verified HLS player. ASS captions use Moewatch's existing plain-dialogue renderer rather than full ASS positioning or karaoke. The Windows sidecar was tested, but the installed Tauri window and installer/update flow were not exercised. Animepahe and AniSnatch remain outside this implementation.

Final sidecar caption verification also passed. The real React player displayed English ASS dialogue for AniZone and English WebVTT dialogue for KickAssAnime after seeking to a known cue near 300 seconds. The playback responses confirmed the requested provider and dub audio. The compiled binary used the final retry/backoff code. The temporary sidecar processes and media folders were closed and removed.
