# KickAssAnime investigation

Checked December 8, 2026, Australia/Sydney. No production code changed.

Direct HTTP access works for the sampled catalogue, episode, player HTML, master playlist, video playlist, both audio playlists and segment range reads. This is enough evidence to start an adapter. It does not establish playback or downloads through Moewatch.

## Observed endpoints

EverythingMoe's https://everythingmoe.com/s/KickAssAnime advertises https://kaa.to/ and a mirror link. `kaa.to` redirects to `https://kaa.lt/` in this run. Use the latter as the current origin and make origin configuration follow existing adapters.

- `POST https://kaa.lt/api/search`, JSON body `{"query":"Cowboy Bebop"}`, returns an array. Each result has slug, title/title_en, year, type and poster. The TV match is `cowboy-bebop-bf60`, year 1998.
- `GET /api/show/cowboy-bebop-bf60` returns title details, `locales: ["ja-JP","en-US"]`, and watch_uri. No AniList/MAL ID was observed. Match title, aliases, year and format through the existing matching helper.
- `GET /api/show/cowboy-bebop-bf60/episodes?ep=1&lang=ja-JP` returns pages plus result. Each page describes its episode range. Each result has episode_number, episode_string, slug, title and duration. The first Japanese episode slug is `aa2f46`. The English list uses a different episode slug, `3a2781`.
- `GET /api/show/cowboy-bebop-bf60/episode/ep-1-aa2f46` returns show_slug, slug, episode_number, language `ja-JP`, and servers. The sampled server is VidStreaming, a `https://krussdomi.com/cat-player/player` URL with id, source and ln query parameters.
- The player HTML contains an Astro island with JSON props encoded as HTML attributes. Its `manifest`, subtitle and thumbnail values are literal URLs. Parse the HTML entity encoding and the Astro tagged value shape. Do not evaluate page scripts.
- The manifest is on `hls.krussdomi.com`, under `/manifest/{id}/master.m3u8`. Subtitle VTT files are on `subst.krussdomi.com`. Neither media path needs a cookie, browser session or client signing in this sample.

## Media checks

The master returned HTTP 403 without headers in Node fetch, PowerShell and Impit. A Referer of `https://krussdomi.com/` alone returned HTTP 200 with Node fetch. An Origin of `https://krussdomi.com` alone also worked. Impit with Referer, Origin and fetch metadata returned 200. TLS impersonation is not required for this sample.

The master is 916 bytes. It declares 1920x1432, 1280x954 and 640x478 video and two external audio renditions, English and Japanese. The audio LANGUAGE attributes use the full names `English` and `Japanese`, so reuse the existing normalization in the media handling. Both audio playlists and the smallest video playlist returned 200. A first segment range from each returned 206 with 1,024 bytes and MPEG-TS sync byte 0x47. This validates acquisition, not decoding.

The separate English episode detail returned `language: en-US` but an empty server list. Do not advertise that episode as a working standalone dub server. The Japanese episode's master does carry English audio. An adapter can expose that only after Moewatch selects the correct rendition and a live playback/download check proves the result.

## Integration requirements and gaps

Use the existing AnimeProvider interface for search, match, episodes, servers and resolve. Preserve language-specific episode slugs. Validate returned show, episode and language before accepting a resolution. Resolve the server and literal manifest fresh. Restrict player and media hosts and validate media URLs through the existing public-address checks. Pass the required Referer into every playlist, audio and segment request. Do not add a browser runtime.

Before enabling the provider, verify pagination on a long show, another title, audio selection, seeking, subtitles and full offline download/playback through Moewatch. No player decoding, full download, packaged-sidecar check or Moewatch end-to-end test was performed in this investigation.

## Evidence

Raw fetched public files and bounded probes are under ignored `artifacts/kaa-investigation`. `probe.mjs` compares Node and Impit requests. `media-probe.mjs` checks both audio renditions and one video rendition. `header-probe.mjs` isolates the required headers. `dub-probe.mjs` establishes the English episode's empty server list, then fails because it expected a first server. It is a diagnostic script, not a production implementation.

REA parent Evidence `ev_572a59c4b88fc94b11fe370e20963880b3351794ceff92ac36490288bf135e71` inspected the shipped 172-byte player entry as inert JavaScript. It imports `VidstackPlayer.Dietbm4Y.js` plus supporting chunks. That narrow analysis has partial graph coverage and proves no runtime behavior. The public HTTP results above establish direct acquisition independently. The main player bundle was fetched and searched as text, not executed.
