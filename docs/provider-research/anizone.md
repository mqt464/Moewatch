# AniZone direct HTTP investigation

Checked December 8, 2026 from the Moewatch Windows workspace. No adapter was added.

AniZone has a working direct HTTP path for the sampled title. No browser, account, CAPTCHA, cookie replay or API credential was needed. This is the site's public web protocol, not a documented third-party API grant.

## Identity and endpoints

EverythingMoe's `https://everythingmoe.com/s/anizone` page declares `siteData.link` as `https://anizone.to/`.

- `GET https://anizone.to/anime?search=Cowboy` returns HTML with an Alpine `items: JSON.parse('...')` catalogue. It includes Cowboy Bebop, slug `xrbp4qkn`, year 1998, TV Series, 26 episodes and title aliases.
- `GET https://anizone.to/anime/xrbp4qkn` returns an inline episode array. Episodes have slug, title aliases, kind, duration and `videos_count`. Oshi no Ko 2024 at `/anime/27fvxfay` independently returned an episode array.
- `GET https://anizone.to/anime/xrbp4qkn/1` returns `vidstackPlayer(JSON.parse('...'))` with `src`, subtitle tracks, fonts, chapter and storyboard URLs. Its source is a master HLS playlist on `seiryuu.vid-cdn.xyz`.
- The episode page lists release selections through `wire:click="setVideo(0)"`. Other release selections need the normal Laravel Livewire POST `/livewire/update` protocol using a fresh page snapshot, CSRF token and session cookies. That POST was not tested. The default release already supplies the sampled sub and dub.

Parse the encoded JSON as data. Do not evaluate Alpine expressions or execute site scripts. The catalogue serializes HTTP URLs, so construct HTTPS paths from validated slugs rather than following those URLs. The JSON has a JavaScript string encoding layer before its JSON encoding layer. A parser must handle both without arbitrary evaluation.

## Live sample

Cowboy Bebop episode 1 default release is JySzE v3. The master declares 360p and 720p video, Japanese original and remix tracks, English original and remix tracks, and a Japanese staff commentary track. Do not confuse commentary with the normal Japanese track.

A fresh Node `fetch` with no browser headers or cookies returned the detail and episode HTML with HTTP 200. The following checks also used Node `fetch`.

| Resource | Observed result |
| --- | --- |
| Master HLS | HTTP 200, valid `#EXTM3U`, 1,199 characters |
| 720p video playlist | HTTP 200, VOD HLS with AES-128 encryption |
| Original Japanese audio playlist | HTTP 200, VOD HLS |
| Original English audio playlist | HTTP 200, VOD HLS |
| First video, Japanese and English segment ranges | HTTP 206, 1,024 bytes each |
| AES key endpoint | HTTP 200, 16 bytes, retained only in process memory |
| First complete 720p video segment | HTTP 200, 1,158,272 encrypted bytes; decrypted to MPEG-TS with sync bytes at offsets 0, 188 and 376 |
| First Japanese segment | HTTP 200, 118,832 encrypted bytes; decrypted to MPEG-TS sync |
| First English segment | HTTP 200, 98,896 encrypted bytes; decrypted to MPEG-TS sync |
| English ASS caption | HTTP 200, 25,674 characters, valid ASS sections |

The source paths contain public asset identifiers, not signed expiring tokens. The report intentionally omits complete media URLs and key bytes.

## Moewatch fit

The existing provider interface needs `search`, `match`, `episodes`, `servers` and `resolve`. These map to the public pages above. No new browser transport is required for the observed endpoints. The existing media proxy supports HLS, AES key URI rewriting, external audio and ASS subtitle tracks. `ResolvedPlayback.audioLanguage` can select Japanese or English in the master.

Catalogue matching can use title aliases, year and format through the existing matching helper. No AniList or MAL identifier was observed in the inspected detail page, so exact AniList matching remains unproven. Episode audio should stay unknown until an episode's source master confirms it. `videos_count` alone does not prove sub or dub support.

An adapter should validate the source CDN, playlist/asset paths and selected audio. Keep key bytes out of JSON, IDs and saved metadata. Preserve the ordinary proxy network validation and response limits. Unsupported release selectors must not be advertised as verified servers.

## Evidence and remaining work

Saved HTTP artifacts are under `work/anizone-*.html`, parser output under `work/anizone-*.json`, and bounded Node probes are `work/anizone-node-http.mjs`, `work/anizone-media.mjs` and `work/anizone-decrypt.mjs`. The decrypt probe prints only key length and media byte counts.

The shipped `vidstack-Djah2DOU.js` bundle is saved as `work/anizone-bundles/vidstack.js`. REA parsed it as inert text. Complete parent Evidence is `ev_8f2e7f59dca91f1fe20d9f8bd1971c43b9a85cf9267c974abd498ada5e314e95`. Summary Evidence is `ev_ef540f2c4a31025da81d808e3e1465ec530bcac2ed650b1956cfb773edad57e9`. The static analysis has partial semantic coverage due to graph and alias limits. It does not establish browser playback. The direct HTTP and decryption checks above establish the live network facts independently.

Not checked: Moewatch playback, decoded video/audio playback, complete downloads, offline playback, packaged sidecar behavior, full catalogue pagination, multiple release POST selection or outage behavior. The positive result is one playable-media network chain, not completed provider integration. Before enabling AniZone, add the adapter and verify sub and dub playback, seek, full download, offline replay and the compiled sidecar through Moewatch.
