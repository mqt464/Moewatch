# Animepahe direct HTTP investigation

Checked December 8, 2026 on this Windows workspace. No adapter was added.

## Result

Direct access remains blocked at the catalogue entry point. Node fetch and Impit with the Chrome TLS profile both received HTTP 403 and an HTML page titled "Just a moment...". Impit is the same HTTP library used by the existing Miruro and ani.pm transport. No successful title, episode, server or media response was observed. Animepahe cannot yet meet the existing provider contract.

## Target and observations

The live EverythingMoe page at https://everythingmoe.com/section/anime contains `/s/animepahe` with `data-link="https://animepahe.pw/"`. Native fetch of https://animepahe.com/ redirected to https://animepahe.pw/ and received the same challenge.

| Request | Transport | Result |
| --- | --- | --- |
| `https://animepahe.pw/` | Node fetch | 403, HTML challenge, 5,060 characters |
| `https://animepahe.pw/api?m=search&q=Frieren` | Node fetch | 403, HTML challenge, 5,181 characters |
| `https://animepahe.com/` | Node fetch | Redirect to `.pw`, then 403 |
| `https://animepahe.pw/` | Impit Chrome | 403, HTML challenge, 5,900 characters |
| `https://animepahe.pw/api?m=search&q=Frieren` | Impit Chrome | 403, HTML challenge, 6,020 characters |
| `https://animepahe.pw/api?m=airing&page=1` | Impit Chrome | 403, HTML challenge, 6,014 characters |

The Impit requests sent the same-origin fetch metadata, Referer and X-Requested-With headers. No cookies, account or browser runtime were used. Challenge documents are saved under `work/animepahe/` for local evidence. Their character counts are response-specific and are not expected test assertions.

## Candidate protocol, not live proof

The fetched source https://github.com/Pal-droid/Animepahe-API/blob/main/main.py describes these routes. This is third-party extractor code, not an official API contract or a current successful observation of Animepahe.

- Search uses `/api?m=search&q={query}` and returns title sessions.
- Title detail uses `/anime/{anime_session}` and obtains a separate numeric ID.
- Episode pagination uses `/api?m=release&id={numeric_id}&sort=episode_asc&page={page}`.
- Server discovery uses `/play/{anime_session}/{episode_session}`. Its parser expects buttons with `data-src`, `data-fansub`, `data-resolution` and `data-audio`.
- Kwik embeds require a second extraction before an HLS media URL is available.

The source is saved as `work/animepahe/reference-main.py`. It was read as text and was not executed. Its Kwik resolver evaluates extracted JavaScript in Node. That approach should not be copied into Moewatch. A bounded parser of the observed player format is required instead.

## Integration requirements and remaining evidence

Moewatch's `AnimeProvider` contract requires search, title matching, episode listing, server listing and resolution. The production direct transport has a fixed hostname allowlist and public-address validation. Adding Animepahe requires explicit validated provider and media hosts, response budgets, cancellation and fresh media resolution. It also requires matching season/title identity, confirmed sub/dub metadata, a valid HLS or MP4 response, and playback and complete offline downloads through Moewatch.

All of those provider-specific checks remain unresolved after the entry-point 403. Browser success, if later observed, would explain the ordinary client protocol but would not establish unattended direct HTTP access. This pass did not use a browser, solve a challenge, obtain a provider credential, or claim that no direct route exists. No shipped client JavaScript was obtained, so no REA static execution claim or Evidence ID applies.
