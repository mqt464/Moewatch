# Additional provider investigation

Checked December 8, 2026. Scope is the eleven providers in the supplied screenshot. DAPI is interpreted here as direct HTTP access to the provider protocol, with no browser required at runtime. None of these checks obtained an official API access grant.

The registry already contains AniKoto, Re:Anime, Gotaku, Miruro, MKissa and ani.pm. Crunchyroll is excluded by request. EverythingMoe lists KotoPlay under /s/anikoto, links kotoplay.to and lists anikototv.bz among its related domains. Both origins returned HTTP 200 with their respective titles. This establishes the directory relationship, not that the two origins have identical playback protocols. No duplicate KotoPlay provider was added.

| Provider | Direct catalogue and episodes | Direct media | Integration decision |
| --- | --- | --- | --- |
| [AniZone](provider-research/anizone.md) | Passed sample search, detail and episodes | HLS, both audio tracks, AES keys and decrypted first segments passed | Ready to implement and validate an adapter |
| [KickAssAnime](provider-research/kickassanime.md) | Passed sample search, detail and episodes | HLS and video/Japanese/English segment ranges passed with required Referer | Ready to implement; prove English audio selection through the Japanese server's master |
| [AniSnatch](provider-research/anisnatch.md) | Bootstrap, search, detail, episodes and servers returned decoded JSON | SnatchCDN returns a browser-verification page | API codec works in the probe; media verification remains unresolved |
| [animepahe](provider-research/animepahe.md) | Cloudflare 403 with Node and Impit Chrome | Not reached | Direct access remains unresolved |

## What counts as support

An adapter must implement the existing search, match, episodes, servers and resolve contract. It must preserve title/season, episode and audio identity, cancellation, bounded responses, host restrictions, public DNS validation and fresh source resolution. Browser execution or a manual CAPTCHA step would not meet the requested direct-access behavior.

Before enabling any provider, verify sub and dub where available, playback progress, seeking, subtitle delivery, a complete download, offline replay and the compiled Windows sidecar. A catalogue response, HTTP 200 verification page or first segment alone does not meet that standard. AniZone also needs correct selection among commentary/remix/original audio; KickAssAnime needs required media headers propagated to every HLS request. The detailed reports distinguish observed network results from inferred adapter choices.

No provider has been added or enabled in this investigation. The production support requirement remains unmet for all four new providers. The positive media findings cover Cowboy Bebop episode 1 and do not establish whole-catalogue reliability. Raw evidence and probes remain in the ignored work/artifacts directories. The shared REA checkpoint is artifacts/additional-provider-evidence.json.

REA checkpoints are connection-specific. AniSnatch evidence is in artifacts/additional-provider-evidence.json. AniZone evidence is in artifacts/anizone-provider-evidence.json. KickAssAnime evidence is in artifacts/kaa-provider-evidence.json. All three connections were checkpointed and reset.

## Implementation follow-up

AniZone and KickAssAnime are now implemented and enabled. The table above records the earlier investigation state. See [implementation and validation](provider-integration-validation.md) for the current behavior, successful live playback/download checks and remaining limits. AniSnatch and animepahe remain unresolved.
