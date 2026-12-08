# AniSnatch direct HTTP investigation

Checked December 8, 2026. No production adapter was added.

EverythingMoe lists anisnatch.to/home and mirrors. The supplied anisnatch.top redirects to anisnatch.cz. Direct HTTPS returned the application shell and build 1.4.8 scripts with HTTP 200.

## Observed API access

The public page provides a token meta tag, configToken, version and serverTime. init.min.js builds AniSnatchConfig. ajax.min.js decodes the public configuration by XOR with the page token, version and server time. Requests encode JSON with base64, hex, a rotated alphabet and reversal, split it into shuffled 25-character pieces, and attach an encoded expiry token and character-sum authentication header. POST paths append the adjusted server timestamp. Responses contain a marker followed by XOR-encoded gzip data. This is an undocumented web protocol. No API credential was acquired.

A local bounded Node probe runs the captured AJAX codec in a VM without ambient filesystem or network access. An explicit XMLHttpRequest substitute sends HTTPS requests. The VM disables dynamic code generation and has a two-second execution limit. This proves the captured codec works in Node; it is not a production parser or browser observation.

| Request | Observed result |
| --- | --- |
| POST /api/init/{timestamp}, token null | HTTP 200, decoded success, session token and server preferences |
| POST /api/search/{timestamp}, keyword Cowboy Bebop, page 1 | HTTP 200, decoded catalogue with title aliases, year, AniList identity and dub metadata |
| POST /api/anime/{timestamp}, id 1, user null | HTTP 200, decoded Cowboy Bebop detail, AniList ID 1 |
| POST /api/loadEPs/{timestamp}, id 1 and bootstrap token | HTTP 200, decoded episode list, episode 1 sub and dub true |
| POST /api/loadSVs/{timestamp}, id 1, ep 1 and bootstrap token | HTTP 200, decoded sub, soft-sub and dub server lists |
| GET /video/{SnatchCDN source}, sub and dub | HTTP 200 browser-verification HTML, no media source |

## Remaining playback gate

The first sub and dub server is SnatchCDN. The player page loads assets/script/session.js and an inline verification script. The script collects parent session/title state, browser and screen properties, frame relationships, time zone, timestamp and a random nonce. It POSTs to /video/{Date.now()} and reloads after success. session.js collects further browser properties under obfuscated keys. The verification POST and resulting media extraction were not reproduced. HTTP 200 from this page does not prove media access.

Other returned servers include AniYT, Pika, OkCDN, Vidwish, Megaplay, BCDN, Onsen and FlixCloud. These labels do not establish extractor compatibility. Their current video routes were not verified. Existing Moewatch extractors provide candidates for a follow-up, not completed integration.

## Evidence and scope

Captured shells and scripts, the read-only string-table expansion and the probe are under artifacts/anisnatch-investigation. Page and server tokens remain local; this report excludes token values and complete source identifiers.

REA parent ev_40435dff5a3946fe4d9464a23216cefec069e5f784f0a0fad0d4a6bbcf11fdb3 covers init.js and ajax.js as inert syntax. Parent ev_598428a5f357bc318b3f9918aab4cdafcc315764647f069575d8642df1a39996 covers selected main/player/session artifacts with partial coverage and graph limits. Neither proves runtime playback. The live Node requests establish the API observations separately.

Search, title identity, episode listing and server listing are answered for the sample. Direct media resolution is unresolved. Moewatch playback, seek, sub/dub selection, full download, offline replay and compiled sidecar checks remain untested. A production adapter must implement a bounded codec without executing arbitrary upstream code, validate session/audio identity and restrict all provider/media hosts before enabling this provider.
