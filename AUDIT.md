## Version 0.2.3 tray memory audit

What this change does: Closing the desktop window releases its WebView while the LAN server stays running when Keep running is enabled. Opening the executable again restores the existing app instead of starting a second server.

Reviewed the desktop lifecycle, tray callers, server ownership, media cleanup, navigation restrictions, single-instance plugin and release paths. Assumed one Windows desktop host with a small number of trusted LAN clients.

Should fix, resolved:

1. **Release notes described an older release** (.github/workflows/release.yml and scripts/release-manifest.mjs).
   - What this is: These files supply the release description and installed-client update notes.
   - Problem: Both still described Discord and player changes, so v0.2.3 would advertise the wrong changes.
   - Fix: Replace both descriptions with the tray memory and executable reopening changes. Bump all version metadata to 0.2.3.
   - If we skip it: Users cannot identify what the update changes.

Validation: Three Rust tests passed, including window-close versus explicit quit/restart behavior. App/API tests: 253 passed and two opt-in tests skipped. Seven relay tests passed. Frontend production build, Discord SDK self-test and rebuilt sidecar smoke test passed.

Verdict: Ship.

Not checked: live desktop tray/reopen interactions, measured WebView2 memory reduction, interactive installer and installed-client upgrade. Reopening loads a fresh UI.

## Version 0.1.21 hotfix audit

What this change does: Prevents shared settings updates from unloading and restarting active playback. Restores a bounded HLS back buffer and releases media after fatal stream errors.

Reviewed the complete pending diff and the connected preferences, shared storage, progress saving, source resolution, provider fallback, media cleanup, player controls and release paths. Assumed one desktop host with a small number of trusted LAN clients. No remaining bug, unused production code, unnecessary abstraction or new dependency found in the patch. Cleanup is shared between fatal HLS errors and normal disposal.

The reset regression failed with the old settings dependency, both with and without the memory changes. With the dependency corrected, MP4 and HLS playback remain mounted, playing and beyond their initial position after an unrelated shared settings update. The request key still includes the actual provider order.

Validation: All 60 player browser tests passed in one final run. App/API tests: 213 passed, two opt-in tests skipped. Seven relay tests passed. Production TypeScript/Vite build, TypeScript unused-code checks, Discord SDK self-test and compiled sidecar smoke test passed. Version metadata and updater notes identify this release as hotfix 0.1.21.

Verdict: Ship.

Not checked: installed-client upgrade, physical devices, live-provider playback and multi-day WebView2 memory growth. The user's installed application was not modified. Hosted updater signing and publication are verified separately below.

Release verification: Windows executable and 67.93 MiB NSIS installer built successfully. Hosted prebuilt signing passed. The downloaded installer signature verifies against the updater public key used by installed clients, and the hosted manifest version, signatures, URLs and hotfix notes match local verification. The hosted installer matches the local build, SHA-256 `5c3ba4ce61588ea39e0a185ea8db1839ecaed4251db1682f6225c9675923bbad`. Published v0.1.21 as the latest desktop release. Cancelled the redundant tag-triggered source build in favour of signing the audited local installer.

## Version 0.1.20 audit

What this change does: Makes mobile controls, long titles and asynchronous layouts more stable. Moves progress feedback to transform animations and keeps keyboard actions immediate. Removes all audit controls and fake catalog data from the application.

Reviewed every pending change and the connected catalog, preferences, library, downloads, navigation, playback and release paths. Assumed one desktop host with a small number of trusted LAN clients.

Should fix (resolved):

1. **Stress tooling lived in application code** (src/catalog.ts, src/main.tsx; fixtures now in tests/stress-ui.spec.ts:4).
   - What this is: The audit added URL-selected fake catalog responses and a toolbar to the normal application entry point.
   - Problem: Stress responses bypassed normal filtering/caching, and the toolbar was visible in normal development until patched. The copied recording script also added unused login/configuration paths.
   - Fix: Remove the runtime toolbar and fake responses. Exercise worst, empty, one and 1,000 results through intercepted API responses in Playwright. Keep one-off recording tools and output in ignored artifacts only.
   - If we skip it: Application code carries a second catalog path and test UI can resurface during development.

2. **Repeated CSS obscured the actual styles** (src/settings/settings.css:141, src/downloads/downloads.css:33, src/styles.css:686).
   - What this is: The mobile pass wrapped some hover rules in identical nested media queries and appended overrides to existing rules.
   - Problem: The same capability checks and declarations had to be read twice and could drift during future edits.
   - Fix: Unwrap identical nested checks, remove duplicate expanded-state selectors, and put wrapping, height and overscroll declarations in their original rules.
   - If we skip it: Behavior currently works, but each follow-up edit has more competing rules to maintain.

3. **New visual behavior needed direct checks** (tests/stress-ui.spec.ts:43, tests/home-editing.spec.ts:86).
   - What this is: Coarse-pointer input sizing and transform-based progress are user-visible changes.
   - Problem: Existing tests checked accessibility values but did not prove that a half-complete progress bar visually rendered at half width, or that settings inputs reached 16px on touch.
   - Fix: Add those checks. Update stale download-route and home-search assertions to the current existing screens.
   - If we skip it: A later CSS override can break touch sizing or progress while the older tests stay green.

Verdict: Ship.

Validation: TypeScript noUnusedLocals/noUnusedParameters and production frontend build passed. App/API tests: 213 passed, two opt-in tests skipped. Seven relay tests passed. The first affected browser run passed all 58 cases. The expanded player/home/search/list run passed 70/71; its one stale Search-heading assertion was corrected and all three home-editing tests passed on rerun. No new dependency, runtime audit UI, fixture route or generated recording is included in the commit. Discord bridge SDK self-test and compiled sidecar production-serving smoke test passed. Windows executable and 68.57 MiB NSIS installer built; local Tauri exited only at updater signing because the private key is hosted in GitHub Actions.

Not checked: physical phones, live provider playback/AniList writes, interactive installer and installed-client upgrade. Layout recordings from the preceding pass cover logged-out route loads, not every authenticated flow; no claim of exhaustive app-wide layout or frame-time verification is made.

Release verification: Hosted prebuilt signing succeeded. The downloaded installer signature verified against the updater public key used by installed clients. Hosted manifest version, signatures, download URLs and notes matched local verification. The hosted installer matches the local NSIS build (SHA-256 cd80d4580e707eaf638626a780840dc3c623ddca2379c4c99c29bde4bc0ddb12). Published v0.1.20 as the latest desktop release. Cancelled the redundant tag-triggered source build in favour of the audited prebuilt-signing job.

## Version 0.1.19 audit

What this change does: Refreshes search with category tabs and reusable poster badges, remembers unfinished searches, and adds episode ranges and jumping. Makes active downloads cancellable, resumes interrupted transfers, keeps audio settings on each device, and unloads failed HLS players.

Reviewed the pending changes and connected catalog, download, media, storage, playback and navigation flows for one desktop host with a small number of trusted LAN clients. No confirmed release-blocking findings. No application-code edits made during review.

Should fix:

1. Score filtering has no UI caller (src/catalog.ts:77, server/app.ts:411, server/catalog/anilist.ts:30).
   - What this is: The catalog API now accepts a minimum community score.
   - Problem: No screen passes minScore, and no test exercises the new query. Every normal search leaves this added path unused.
   - Fix: Remove the unused score option until a screen needs it, or add a focused API test before exposing it.
   - If we skip it: An unused query path remains to maintain; existing search is unaffected.

Verdict: Ship.
Lean: -6 lines possible.

Validation: 213 app/API tests passed, two opt-in tests skipped; seven relay tests passed. Production TypeScript/frontend build passed. Affected browser run: 87 passed, six failed. Failures target older settings headings/storage markup, removed No video source text, and the old list removal control; the settings and removal implementations are unchanged by this diff. All changed search/category, episode-range, cancellation, tab navigation and player checks passed. The working diff has one extra blank line at the end of sharedStorage.ts.

Not checked: physical devices, live upstream providers or AniList writes, interactive installation and installed-client upgrades. Local Windows executable and NSIS packaging completed. Discord SDK self-test, compiled sidecar smoke test and TypeScript unused-code checks passed. Hosted signing succeeded. Downloaded installer signature verified against the installed-client public key; remote manifest version, notes, signatures and URLs matched. Uploaded installer matches the local build. Published v0.1.19 as latest. Installer SHA-256: 6d8be49c02b088fb33a5f14e96fbd3844f96abfe4abc4de56b88496dd604d00f.

## Version 0.1.18 audit

What this change does: Recovers HLS playback from temporary failures and advances automatic playback through provider priority after fatal media errors. Preserves fullscreen across episodes, corrects AniList favourite state using paged membership, and fades navigation during page changes.

Looks good. Ship.

Reviewed the pending diff and connected playback, routing, preferences, account caching and release flows for one desktop host with optional trusted LAN clients. No confirmed production-code findings. No application-code edits made during review.

Validation: 209 app/API tests passed, two opt-in tests skipped; seven relay tests passed. Production frontend and TypeScript build passed. All 56 player browser tests passed; seven of nine provider tests passed. Two existing provider-settings failures expect visible Configured/Unknown text where the UI now exposes accessible status icons.

Verdict: Ship.
Not checked: physical devices, live AniList writes, live providers, interactive installation and installed-client upgrade. Local Windows application and NSIS installer built successfully; Discord SDK self-test, compiled sidecar smoke test and TypeScript unused-code checks passed. Hosted prebuilt signing succeeded. Downloaded installer signature verified against the installed-client public key; remote manifest version, signatures, URLs and notes matched local verification. Uploaded installer matched the local build. Published v0.1.18 as latest. Installer SHA-256: 2fed8e0ffbbf9ca11b7d1884ceb895875471dd97e60a920f28a4c4b3cc94bc69.

## Version 0.1.17 hotfix audit

What this change does: Restores native video picture-in-picture and removes the document PiP wrapper that interrupted volume dragging and cleared player menu focus. Simplifies player settings to Provider and Server and removes the subtitle delay control.

Reviewed the pending changes, connected player and preference consumers, settings conventions, tests, and release packaging for one desktop host with optional trusted LAN clients.

Must fix (resolved): The pending player change read only the legacy autoplay key, ignoring saved v0.1.16 preferences. Kept the current preference as the source of truth; the regression check sets conflicting old and current values and verifies autoplay stays disabled.

Verdict: Ship.

Validation: 209 app/API tests passed; two opt-in tests skipped. Seven relay tests and all 67 player/settings browser tests passed. Production build passed. Native video PiP toggle/dismissal/rejection, volume dragging, menu focus and settings persistence are covered.

Not checked: interactive native WebView2 PiP, physical devices, live provider playback, installer interaction and installed-client upgrade. The hosted source build stopped because its Discord SDK download secret is unset. Built the Windows installer locally with the pinned SDK and existing Rust toolchain; the Discord bridge self-test passed. The prebuilt-signing workflow succeeded, and the downloaded installer signature verified against the existing updater public key. Verified updater version, platform signatures and download URLs before publishing v0.1.17 as the latest release. Installer SHA-256: 464be7dba54f1c64a025aa4ef41fee8a5a85bcb0e60e96cdcc6b87d84ef24fb9.

## Version 0.1.16 audit

What this change does: Adds settings for playback, subtitles, appearance, accessibility and local data backups. Adds concurrent downloads and storage limits, revocable LAN devices, installed LAN launch links, a picture-in-picture window with player controls, and immediate favourite feedback with rollback on failure.

Looks good. Ship.

Reviewed the pending changes and connected account sync, preference persistence, download queue, host-only routes, sharing authentication, player controls and release packaging for one desktop host with a small number of trusted LAN clients. No release-blocking findings were confirmed. The review made no application-code changes.

Validation: 209 app/API tests passed; two opt-in tests skipped. Seven relay tests passed. Production frontend and TypeScript unused-code checks passed. The affected browser run had 69 passes and one volume-tooltip opacity failure; that test passed on its focused rerun. This does not claim the entire browser suite passes.

Not checked: physical mobile devices, live AniList writes, live provider playback, interactive installation and installed-client upgrade.

## Version 0.1.15 audit

What this change does: Keeps Moewatch's player controls in element fullscreen wherever the browser supports it. Uses native video fullscreen when element fullscreen is unavailable.

Reviewed every pending change and the connected player, watch dialog, subtitle, picture-in-picture, watchparty and release flows. Assumed one player per browser or desktop window, with optional trusted-LAN and watchparty clients.

Must fix (resolved):

1. **Portrait fullscreen uses the wrong scrub direction** ([CinemaControls.tsx](src/playback/CinemaControls.tsx))
   - **What this is:** Portrait touch playback normally rotates the player to landscape.
   - **Problem:** Element fullscreen removes the CSS rotation, but the scrub preview still reads vertical pointer movement.
   - **Fix:** Read horizontal movement when the player is in element fullscreen. Added a portrait touch regression test.
   - **If we skip it:** The preview timestamp does not match the point touched on the timeline.
2. **Failed native exit disables playback controls** ([CinemaControls.tsx](src/playback/CinemaControls.tsx))
   - **What this is:** Native video fullscreen uses the browser's playback controls.
   - **Problem:** The error handler disables those controls if leaving fullscreen throws.
   - **Fix:** Restore the previous controls value on failure. Added a native exit failure test.
   - **If we skip it:** The video can remain fullscreen without playback controls.

Should fix (resolved):

3. **Overlapping fullscreen states** ([CinemaControls.tsx](src/playback/CinemaControls.tsx))
   - **What this is:** The initial fix tracks fullscreen and native fullscreen with separate React state values.
   - **Problem:** Every transition must update both values, and their types allow contradictory states.
   - **Fix:** Use one inline/custom/native state value. Remove the duplicate state updates and redundant cleanup transition.
   - **If we skip it:** Future entry or exit changes can leave subtitles, controls and the button out of sync.

Changes included:
- Prefer fullscreen on the complete player, with a request to hide browser navigation UI.
- Fall back to native video fullscreen when element fullscreen is unavailable.
- Keep custom controls, menus, subtitles and shortcuts in element fullscreen.
- Enable native controls and subtitle tracks only during native video fullscreen.
- Synchronize entry, browser-driven exit, button exit and source/unmount cleanup.
- Reset fullscreen positioning and rotation to fill the display.
- Fix portrait touch scrub previews and preserve controls after a failed fullscreen exit.
- Replace overlapping fullscreen state values and redundant cleanup work.
- Update fullscreen failure coverage and add element fullscreen, native fallback, portrait touch and exit failure coverage.
- Bump npm, Tauri and Rust versions to 0.1.15.
- Replace stale updater notes with this release's fullscreen changes.

Validation: All 50 player browser tests passed. App/API tests passed 206, with two opt-in tests skipped. All seven relay tests passed. TypeScript and unused-code checks passed. Production frontend, Discord SDK load/credential self-test and compiled Bun sidecar passed during desktop preparation.

Verdict: Ship.
Not checked: Physical iOS/Android devices, interactive desktop fullscreen, installation and installed-client upgrade.

## Version 0.1.14 audit

What this change does: Enables direct mKissa MP4 playback and downloads for sub and dub. Adds saved provider priority, a downloaded-title Library, a sleep timer and confirmation before unattended autoplay continues.

Reviewed all pending tracked and new files and connected playback, provider, preference and download flows. Assumed one desktop host with optional trusted-LAN clients.

Should fix (resolved):

1. **Unused iframe resolver** (server/extractors/mkissa-player.ts)
   - **What this is:** The old Fm-Hls helper resolves an intermediate iframe.
   - **Problem:** No production caller uses it; the enabled adapter supports direct MP4 sources.
   - **Fix:** Removed the helper, its URL constants and three obsolete tests.
   - **If we skip it:** An unused protocol still needs maintenance.
2. **Repeated provider logic** (src/settings/ProviderRow.tsx, src/preferences.ts)
   - **What this is:** Settings label provider status and repair saved priority lists.
   - **Problem:** Status text is duplicated, and priority entries are deduplicated twice.
   - **Fix:** Compute the status label once and use one Set for priority repair.
   - **If we skip it:** Future edits can leave labels inconsistent and retain needless work.
3. **Stale browser assertions** (tests/settings.spec.ts)
   - **What this is:** Tests check provider configuration and row geometry.
   - **Problem:** They expect removed text and a label shorter than the new 32px reorder button.
   - **Fix:** Assert the accessible status icon and the current handle height.
   - **If we skip it:** Correct settings behavior fails release checks.

Additional fix: Rebind the watch-dialog pause guard when the media source changes.

Changes included:
- Enable build-193 mKissa bootstrap, signed encrypted episode requests, identity checks and fresh direct URL resolution.
- Support Yt-mp4 and Mp4Upload sources, prioritize Yt-mp4 and restrict upstream media URLs.
- Replace the old diagnostic with a bounded TypeScript direct-resolution probe; update provider documentation.
- Add drag and keyboard provider reordering, persist repaired priorities and validate priority requests on the API.
- Apply priority to automatic playback and fallback selection.
- Add Library navigation and deduplicated title cards for completed downloads.
- Add sleep timer, remaining time, unattended autoplay checks and explicit resume/stop dialogs.
- Add provider crypto, URL safety, ordering, Library and watch-session tests and browser coverage.
- Remove the redundant Gotaku settings note; retain its limitation in server documentation.
- Remove unused iframe research code and duplicate status/preference work.
- Bump npm, Tauri and Rust versions to 0.1.14.

Validation: 206 app/API tests passed; two opt-in tests skipped. Seven relay tests passed. Production frontend, TypeScript unused-code checks, compiled Bun sidecar and isolated sidecar smoke test passed. All 68 affected browser tests passed.

The source-build workflow passed tests but could not package without its private Discord SDK setting. Stopped the workspace Discord helper to release its build lock, then built the native application and NSIS installer locally using the checksum-verified SDK. The prebuilt signing workflow passed; downloaded installer signatures were also verified locally against the installed-client public key. Published the installer, signature and updater manifest for v0.1.14. Interactive installation, installed-client upgrade, live provider playback and multi-client watchparty behavior were not manually repeated.

Verdict: Ship.
Lean: -56 net lines in the extractor and its tests compared with the previous commit.

# Release audits

## Version 0.1.13 audit

Reviewed all pending tracked and new files for the documented desktop host and small watchparty load.

- Add AniList discussion threads, paged replies, likes, Markdown, images and spoiler disclosures.
- Add AniList favourites and recommendations based on favourites and watched titles.
- Share account-isolated AniList request caching, concurrent reads, rate-limit cooldown and stale read fallback; invalidate reads after writes.
- Throttle automatic account sync while keeping manual refresh fresh and queued edits durable.
- Add homepage customization: row order, visibility, hero visibility, reset, and portrait or landscape watching cards.
- Add episode artwork, progress and remaining time to landscape watching cards.
- Refresh series layout, metadata, genre links, episode ranges, synopsis and responsive styling.
- Add page titles that follow navigation, episodes and browser history.
- Add picture-in-picture controls and separate Discord activity/watchparty preferences.
- Wait for watchparty members to load the next episode before resuming together; show readiness avatars.
- Keep keyboard navigation instant and respect reduced-motion settings.
- Retry timed-out media downloads.
- Remove unused discussion thread payload and view counts; reset discussion pagination when changing anime.
- Update settings documentation and bump npm, Tauri and Rust versions to 0.1.13.

Validation
184 app/API tests passed, two opt-in tests skipped; seven relay tests passed. All 87 browser tests covering changed areas passed, followed by seven affected tests after cleanup. Production build and TypeScript unused-code checks passed.

Interactive installation, real-account AniList actions, multi-client Discord playback and an installed-client upgrade were not manually tested.

# Initial release audit

## Version 0.1.8 hotfix audit

Reviewed all pending changes to Discord presence, LAN install assets, touch navigation, scrollbar compatibility and regression tests. Excluded Mkissa code as requested.

- Merged duplicate hover media blocks. No dead code or unused exports found in the changed code.
- Checked profile propagation, playback timestamps, public branding allowlist and manifest MIME type.
- Bumped npm, Tauri and Rust package versions to 0.1.8.

Validation: 145 app/API tests and seven relay tests passed. Two opt-in tests skipped. Both mobile navigation tests passed in Chromium and WebKit. TypeScript unused-local and unused-parameter checks, production build, compiled Windows sidecar and sidecar smoke test passed. Interactive installation and installed-client upgrades were not tested locally. Native signing and updater artifacts run through the release workflow.

## Version 0.1.7 hotfix audit

Reviewed the direct HTTP transport, provider adapters, shared DNS validation, media reads, desktop packaging, regression tests and paused mKissa research.

- Replaced Miruro and Settlar browser requests with in-process Impit HTTP requests and browser-compatible TLS and fetch headers.
- Preserved certificate verification, public DNS validation and pinned connections through a private loopback CONNECT tunnel. Restricted hosts, redirects, forwarded headers, timeouts and response sizes.
- Kept HEAD asset lengths and cancellation behavior under regression coverage. Removed the redundant browser-availability switch.
- Removed Chromium from desktop resources and CI installation. Bumped npm, Tauri and Rust package versions to 0.1.7.
- Retained the mKissa direct-bootstrap diagnostic and documented its CAPTCHA and player blockers. The provider remains disabled.

Validation: 144 app/API tests and seven relay tests passed. Two opt-in browser tests were skipped. Production build, TypeScript unused-local/unused-parameter checks, compiled Bun sidecar and isolated sidecar smoke tests passed. Live sub/dub resolution, HLS master/variant delivery, range segments and four full downloads passed for Miruro and ani.pm. ani.pm subtitle samples returned data. An isolated compiled Windows sidecar served both providers without workspace dependencies or Chromium. Saved manifests used local references. Decoded video playback, interactive installation and an installed-client upgrade were not repeated. Native installer signing and updater artifacts are verified in the release workflow before publication.


## Version 0.1.6 audit

Reviewed every pending tracked and new file covering featured selection, catalog metadata, playback, touch controls, storage display, PWA assets and tests. Excluded Mkissa code as requested.

- Removed an overridden player transition rule and merged duplicate home-content declarations.
- Used the existing playback-link check for both string and object destinations.
- Ignored Bun temporary build files in Vite to prevent EBUSY watcher crashes during desktop preparation.
- Scoped the home artwork assertion to the accessible featured region so the skeleton copy cannot cause strict locator failures.
- Bumped npm and desktop versions to 0.1.6.

Validation: 139 app/API tests passed, two opt-in tests skipped, seven relay tests passed, 41 focused browser tests and the home artwork test passed. TypeScript unused-local and unused-parameter checks, production build, compiled desktop sidecar and isolated sidecar smoke test passed. The initial full browser run had 102 passes and 13 failures, including existing legacy expectations and failures affected by concurrent desktop compilation crashing the dev server. The focused rerun passed after the watcher fix. No other dead code or duplicate implementation was found in the pending changes. Interactive installation and installed-client upgrades were not tested locally. Native packaging runs in the release workflow.

## Version 0.1.5 audit

Reviewed the provider adapters, extractors, browser transport, media proxy, downloads, desktop packaging, settings and their tests.

- Shared the duplicate playback and download playlist rewriting code, preserving header filtering and explicit HLS metadata.
- Replaced a redundant browser staging path comparison with a parent-directory check.
- Retained unfinished MKissa integration for later completion. It remains unconfigured in production. API regression coverage checks provider status, availability, playback and downloads without upstream calls.
- Bumped npm and desktop versions to 0.1.5.

Validation: 133 app/API tests, seven relay tests, 21 affected browser tests and the production build passed. Two opt-in live browser tests were skipped. Interactive installer and updater checks were not repeated.


## Version 0.1.4 hotfix audit

Reviewed all pending changes to playback, scrub previews, error presentation, styles and browser tests.

- Consolidated duplicate play/pause handling, including ignored AbortError rejections and checks against replaced video elements.
- Removed the unused file-input reference and five obsolete source-attribution CSS rules.
- Kept subtitle and fullscreen failures as nonfatal status messages. They no longer pause working video or show a fatal error overlay.
- Restored retry for failed availability checks, which otherwise left every provider disabled.
- Retained MediaSource-first HLS playback and preview loading, with native playback as the fallback when MediaSource is unsupported.
- Renamed the buffering test to describe its spinner and bumped npm and desktop versions to 0.1.4.

Validation: 102 app/API tests, seven relay tests, 32 focused player/loading/updater browser tests, TypeScript unused-local and unused-parameter checks, production build, compiled Bun sidecar and isolated sidecar smoke test pass. Browser coverage includes subtitle/fullscreen failures, availability retry, server switching, interrupted play and native-HLS detection. Native installer generation runs in the release workflow. The full browser suite, native-only HLS fallback, interactive installation and installed-client upgrade were not repeated. Existing browser findings below remain open.

## Version 0.1.3 hotfix audit

Reviewed every pending tracked and new file, including download concurrency, retries, estimates, prefetch cancellation, connection pooling, LAN links, native permissions and tests. No additional dead code or duplicate implementation was found in the pending changes.

- Removed a redundant outer response variable in media planning.
- Rechecked prefetch age after awaiting resolution so a slow lookup cannot bypass the one-minute freshness limit.
- Fixed the moving speed window so a stalled transfer reports zero even when clients have not polled for more than five seconds.
- Isolated the compiled-sidecar smoke test with a temporary data directory and an available port. The previous fixed port could hit a running app's LAN listener.
- Bumped the desktop and npm versions to 0.1.3.

Validation: app/API tests, seven relay tests, ten focused download/shared-access/updater browser tests, TypeScript unused-local and unused-parameter checks, production build, compiled Bun sidecar and isolated sidecar smoke test pass. Native installer generation runs in the release workflow. The full browser suite and interactive installation, sign-in and upgrade were not repeated. Existing browser findings below remain open.

Reviewed the entire initial source tree, authentication relay, API trust boundaries, media proxy, provider adapters, playback, preferences and release packaging. This is a source review and automated verification, not a penetration test.

- Existing browser/server commands remain available. Desktop serves the same frontend and API on loopback only.
- Desktop navigation stays on its own origin. Native permissions cover only that origin and main window. No frontend shell execution permission is granted.
- AniList approval runs in the system browser. The relay verifier and account tokens remain server-side. Session encryption uses a persistent installation key.
- Desktop storage uses a fixed origin so library state survives restarts. Session files are outside the install directory so upgrades preserve them.
- Updater checks do not download. Installation requires the Settings button. Tauri verifies signatures against the bundled public key. Signing keys are excluded from Git.
- The initial checkout had no commits or remote. Private environment files, session storage, build output and local artifacts are excluded from the first commit.
- npm audit reports four high-severity entries through picomatch, fdir, tinyglobby and Vite. The registry currently offers picomatch 4.0.7, which the advisory marks affected. No forced Vite downgrade was applied. These are build/development dependencies, not bundled desktop API dependencies. Recheck when patched packages are available.
- Provider availability depends on external services. WebView2 codec support can differ from a full browser.

Validation: TypeScript and Vite production build, compiled Bun sidecar, 82 app/API tests and 7 relay tests pass locally. Windows native compilation and installer generation run in the release workflow. Interactive installer, real-account sign-in and upgrade from a previous version require manual validation. There is no previous desktop release for an end-to-end update test.

## Expanded browser audit

The full Playwright run completed with 74 passes and 11 failures. Focused Settings and desktop updater coverage passes, including consent before download/install. Nine crypto/extractor tests also pass under the Bun runtime used by the desktop sidecar. The compiled sidecar smoke test serves the home page, deep links and configured account status successfully. The relay TypeScript check and deployed health check pass.

Open browser findings are in frontend.spec.ts, loading.spec.ts, polish.spec.ts, providers.spec.ts and scroll-fades.spec.ts. Several assertions target removed controls or old copy, including Preferred provider, Appearance and No video source. Other failures concern buffering, reduced motion, mobile fades, hero positioning and list removal. These need individual triage; this release does not claim the entire browser suite passes.

Concurrent working-tree edits in CinemaControls.tsx and playback.css were reviewed. They wrap the countdown label in a span and restyle its buttons to match the skip control. No authentication or update logic changes appear in that diff. They remain outside the release commit because they arrived during release preparation.

The native updater cleanup also owns the bundled server as a Tauri resource. Both normal exit and updater cleanup stop that process before replacement. The README now contains only installation, usage and essential development commands.

## Version 0.1.2 audit

Reviewed all pending tracked and new files covering downloads, local playback, shared access, shared storage, tray lifecycle, scrub previews, update controls, styles, documentation and tests.

Fixed during review:

- Consolidated the duplicated shared-storage key allowlist and removed unused imports, unreachable popover branches, unused CSS and an overridden preview declaration.
- Bounded shared-storage initialization to three seconds so an unavailable host cannot block application startup indefinitely.
- Rejected malformed shared-storage writes and restored in-memory values when persistence fails.
- Validated restored download directories and episode numbers before queue processing can remove partial files. Corrupt indexes preserve existing files and report an error.
- Corrected bandwidth-only HLS variant selection and rejected the invalid zero-length suffix range `bytes=-0`.
- Removed a redundant filesystem error handler and retained the existing fallback to the nearest accessible ancestor.

Validation: 92 app/API tests and 7 relay tests pass. TypeScript with unused-local and unused-parameter checks passes. The production frontend and compiled Bun sidecar build successfully, and the desktop sidecar smoke test passes. The full Playwright run reports 82 passes and 11 failures in frontend, loading, polish, providers and scroll-fades. These correspond to the existing open browser findings above, including removed controls and old player markup. All download, shared-access, desktop-update, details, player and settings tests pass. Installer and native Rust compilation run in the release workflow because Rust is not installed locally. Interactive installation, tray behavior on a real desktop, real-account sign-in and upgrading an installed client still require manual validation.

Shared access is an opt-in additional LAN listener protected by a secret link and HttpOnly cookie. Connected devices use the host account and can manage shared library data and downloads, including choosing a host folder by path. Sign-in, sign-out, sharing configuration and the native folder picker remain host-only. Use the link only on a trusted network; the LAN listener uses HTTP. Disabling sharing closes its connections.
