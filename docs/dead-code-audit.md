# Dead code audit

What this repo does: Moewatch is a local anime catalog, player and download manager. A React interface calls a local API, provider adapters and media proxy. The Windows desktop app adds a Rust host and a native Discord bridge. The assumed load is one person using one local application, with optional watchparty participants.

The user requested fixes after the audit. The items below record the confirmed findings and their fixes.

## Should fix

1. **An obsolete script stages Chromium for a package that no longer includes it.** `scripts/prepare-provider-browser.mjs`, deleted.
   - What this is: The script copies the Playwright browser into `src-tauri/provider-browser`.
   - Problem: No source, workflow, build command or documentation calls the script or consumes its output. The desktop preparation script compiles the API and Discord bridge; Tauri bundles those and the frontend.
   - Fix: Delete the unused 14-line script. Keep the browser infrastructure and live browser tests, which still have callers.
   - If we skip it: A maintainer can run an obsolete preparation step that copies a browser without affecting the application.

2. **An unused URL helper duplicates validation work.** `server/providers/common.ts`, former `sameOriginUrl` function.
   - What this is: The helper parses a URL and checks its origin.
   - Problem: The entire repository has no caller. Its only occurrence was its declaration.
   - Fix: Delete the six-line function. Retain `absoluteUrl`, which providers use.
   - If we skip it: Maintainers must review a validation path that never runs.

3. **The relay test fixture has unused exchange controls.** `auth-relay/worker.test.ts`.
   - What this is: `holdExchange` and `releaseExchange` create and release a promise.
   - Problem: No test calls either method, and nothing reads or awaits the promise. The fixture rejects outbound AniList requests instead.
   - Fix: Delete both methods and the `wait` and `release` variables. The relay passes the TypeScript unused-variable check afterward.
   - If we skip it: The fixture suggests it can pause an exchange even though the exchange never waits.

4. **An unused API type describes a response no caller types with it.** `shared/api.ts`, former `EpisodesResponse` type.
   - What this is: A type alias for an episode response.
   - Problem: No source, test or configuration references it.
   - Fix: Delete the one-line alias. This changes no runtime response.
   - If we skip it: The unused contract adds another declaration to maintain.

5. **A pure playback test imports browser initialization.** `src/playback.test.ts` and `src/playback/watchSession.ts`.
   - What this is: Tests import `canResume` through the video component.
   - Problem: Importing the component initializes preferences and reads `window.matchMedia`. Node has no `window`, so the complete playback test file fails before its tests run.
   - Fix: Move the unchanged function into the existing watch-session logic module. Update its production caller and test import.
   - If we skip it: The unit suite cannot verify resume behavior or the other cases in that file.

## Inventory and retained candidates

- All 348 top-level exported declarations in `src`, `server` and `shared` were screened by identifier references across tracked source, tests, configuration and documentation. Candidates were then searched with `rg` across the repository, including string references. Only the two declarations listed above had no references, including within their own modules.
- All non-test `src` and `server` JavaScript and TypeScript modules had incoming module-name references. This was a candidate scan, not proof that every execution branch is reachable.
- No installed runtime dependency was confirmed unused. Keep `torph` and `skullet`, which the current text-motion and skeleton UI use. The Markdown packages render discussion content. Rust plugin dependencies have registrations or imports in the desktop entry point.
- Keep provider adapters and the registry. All eight adapters are registered. Keep `server/infrastructure/browser.ts` and the mKissa browser extractor because code and opt-in tests still reference them. Direct HTTP becoming the default does not prove the browser code is unused.
- Keep live probe and desktop smoke scripts. These are manually invoked diagnostics, so lack of an npm script is insufficient evidence for deletion.
- No duplicate implementation was confirmed safe to merge. Provider parsing, URL validation and transport code have different input rules, credentials and security constraints. Similar code alone is insufficient evidence that changing one should change the other.
- Keep exported helper names that are used only inside their own modules. Removing their export does not reduce shipped JavaScript or memory and would add churn without a demonstrated benefit.
- No speculative CSS, image or icon deletion was made. Dynamic class names, platform packaging and external metadata can reference those assets.

## Validation

- `npm test`: 259 tests, 257 passed, two opt-in tests skipped, no failures.
- `npx tsc --noEmit --noUnusedLocals --noUnusedParameters`: passed for the main frontend, server and shared TypeScript project.
- `npx tsc -p auth-relay/tsconfig.json --noUnusedLocals --noUnusedParameters`: passed.
- `npm run relay:test`: seven passed.
- `node --test website/site.test.mjs`: four passed.

Verdict: The confirmed dead code is removed. No dependency removal is justified by this scan.

Lean: 21 source lines removed, excluding the relay fixture fragments and the behavior-preserving helper move. Zero dependencies removed.

Not checked: Every branch of the native C++ bridge and Rust host, generated/vendor code, runtime CSS coverage, external consumers of manually invoked scripts, and live upstream provider behavior. Existing user edits were preserved. This audit does not claim that a static scan proves the absence of all dead code.

