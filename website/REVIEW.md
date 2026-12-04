What this change does: Adds a public download website for Moewatch. It displays four real app screenshots and a Windows installer history. Expected load is anonymous visitors reading static files on GitHub Pages.

## Must fix

1. **The download list stops at the day the site was made** (`website/releases.json`, `website/build.mjs`).
   - **What this is:** The homepage selects the newest installer from a saved release list.
   - **Problem:** Publishing another app version would leave the old version on the homepage.
   - **Fix:** Deployment fetches all published stable releases and runs again when a release is published. Completed in the Pages workflow and build script.
   - **If we skip it:** Visitors download an old installer until somebody edits the list manually.

## Should fix

2. **Old style overrides still control the page** (`website/style.css`).
   - **What this is:** Each design revision added overrides to the previous layout.
   - **Problem:** Deleted provider and gallery layouts retained rules, including conflicting first-child selectors. A later edit could reactivate the wrong layout.
   - **Fix:** Replaced the accumulated CSS with one set of rules for the final design. Removed the Versions heading and its sidebar layout.
   - **If we skip it:** Small changes remain hard to predict and review.

3. **Unused assets would be published** (`website/assets`).
   - **What this is:** Removed features left provider logos, a large favicon and an author avatar behind.
   - **Problem:** Those files added more than 2.9 MB to the repository and deployment without being used.
   - **Fix:** Deleted unused assets. Deployment copies only website pages, styles, JavaScript, release data and the remaining public assets. A test checks that development files are excluded.
   - **If we skip it:** Every deployment stores and transfers files the site does not need.

All findings above are fixed. Verified four site tests, JavaScript syntax, a live GitHub release refresh, production packaging, local version rows, carousel progress and layout overflow. The website commit excludes the unrelated app changes already present in the workspace.

Verdict: Ship.

Not checked: physical-device performance and cross-browser rendering.
