What this change does: Adds action notifications, optional text motion and touch seeking. Reduces AniList requests and shared-storage traffic, updates provider support and removes unused code.

Reviewed pending changes against v0.2.3 and their connected account, playback, provider, preference and desktop release paths. Assumed one desktop host with optional trusted shared clients.

## Should fix, resolved

1. **Obsolete declarations and preparation script.** See `docs/dead-code-audit.md` for the earlier cleanup included in this release.
   - What this is: A Chromium staging script, an unused URL helper, an unused API type and unused relay fixture controls.
   - Problem: No caller uses them. The staging script copies a browser that desktop packaging no longer includes.
   - Fix: Retain their deletion after checking references and desktop preparation commands.
   - If we skip it: Maintainers must review and maintain paths that never run.

2. **Library queries repeat the same metadata contract.** `server/account.ts`.
   - What this is: List reads and list writes return the same anime metadata.
   - Problem: Both queries contain the same long field list. Adding a field to only one leaves refreshed entries different from saved entries.
   - Fix: Share one field string between both queries. Keep collection metadata conditional.
   - If we skip it: Changes to library metadata require two matching edits.

3. **Text motion breaks old browser assertions.** `tests/player.spec.ts`.
   - What this is: Animated labels have a visible copy and a screen-reader copy.
   - Problem: Countdown assertions match two elements. Watchparty assertions read doubled text. The touch test also taps volume controls hidden by the new layout.
   - Fix: Target the intended countdown and screen-reader labels. Check that touch volume controls are hidden and retain the toolbar seek checks.
   - If we skip it: Correct application behavior fails the release tests.

## Nice to have, resolved

4. **Shared polling parses preferences repeatedly.** `src/sharedStorage.ts`.
   - What this is: Polling merges shared preferences with device audio settings.
   - Problem: A changed preference value runs the same merge three times, including JSON parsing and storage reads.
   - Fix: Compute the merged value once and reuse it for comparison, storage and the change event.
   - If we skip it: Every changed preference poll repeats work.

5. **Unused cache data and redundant provider alias.** `server/infrastructure/anilist.ts`, `server/providers/mkissa.ts`.
   - What this is: Each cache entry stores a scope already present in its key. The provider has two constants for the same site.
   - Problem: No code reads the entry scope, and the site alias adds no behavior.
   - Fix: Delete the entry field and use the existing site constant.
   - If we skip it: Cache entries retain unused data and the provider retains a second name for one URL.

## Validation

- App/API tests: 271 passed, two opt-in tests skipped.
- Relay tests: seven passed. Website tests: four passed.
- TypeScript unused-local and unused-parameter checks passed for the app and relay.
- Production frontend, Discord SDK self-test, compiled Bun sidecar and desktop sidecar smoke test passed.
- Browser selection covered notifications, text motion, player, settings, downloads and list status. The first run passed 124 of 133. Eight failures passed on a single-worker recheck after assertion fixes. The remaining touch-layout assertion was corrected and checked separately.
- Windows native application compiled using the existing Rust installation in `C:/tmp`.

Verdict: Ship after installer packaging and updater signing succeed.

Lean: Removed 21 source lines in the earlier dead-code cleanup, plus unused fixture fragments. This review also removes one repeated metadata field list, one alias and one cache field. No runtime dependency was confirmed unused.

Not checked: Interactive installation, installed-client upgrade, physical touch devices, live account changes and live provider playback. Static searches cannot prove every runtime branch or CSS rule is reachable. The full browser suite was not run.
