# Moewatch website

Published with GitHub Pages at https://mqt464.github.io/Moewatch/.

The `github-pages` environment must allow branch `main` and tags `v*`. Release-triggered runs use the release tag as their deployment reference even though the workflow checks out main. Without the tag policy GitHub rejects the deployment before any build steps run.

Preview from the repository root:

    node node_modules/vite/bin/vite.js website --config website/vite.config.mjs

Checks and a local production build:

    node --test website/site.test.mjs
    node website/build.mjs

The build writes only public files into artifacts/pages, which is ignored by Git. Add --refresh to fetch all published stable GitHub releases. GitHub Actions does this on website changes, published releases and manual deployment.

The homepage uses four 1600 x 900 screenshots: Discover, Re:Zero episode 7 at the first decoded frame of 14:10, Search, and My List. The Re:Zero frame timestamp is 850.015 seconds; the previous frame is 849.974 seconds. It was paused for capture with fully visible controls and demonstration watch-party avatars.

The user's supplied profile picture appears in browsing screenshots. Party API calls were intercepted in the capture tab only; no invitations or messages were sent. The source app was not modified.

The gallery is non-clickable. Pagination has equal 14px visible gaps. The active indicator fills for seven seconds; manual pointer selection restarts it. Keyboard focus pauses cycling, and Space toggles pause/resume. Reduced motion disables automatic cycling. Crossfades use 220ms, button feedback 130ms, and the single feature-group entrance 500ms. All use the existing ease-out curve except the linear progress timer.

Six feature icons use Lucide SVG markup. The site has no React runtime and no new dependencies. Versions lists only full Windows installer filenames and dates, with no visible page heading. The current version is shown under Download, and Source opens in a new tab.

Review findings and fixes are in REVIEW.md. Physical-device and cross-browser checks remain unperformed.
