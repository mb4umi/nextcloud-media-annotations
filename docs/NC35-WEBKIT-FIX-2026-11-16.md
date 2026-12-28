# NC35 WebKit Viewer startup fix — 2026-11-16

All ten originally failing NC35 WebKit case identities pass with the Viewer correction. The three affected partitions now have **74 passes, zero failures and four expected fullscreen capability skips**, with two workers and zero retries. This is a fix to NC35's bundled Viewer dependency, tested in an explicitly authorized isolated Docker stack; it is not injected into Media Annotations or installed in the persistent previews.

## Reproduction and correction

The new baseline ran all 26 cases in each affected partition, preserving the preceding workflows and workload. It reproduced seven missing-Viewer failures: two of the original ten identities and five other cases at the same startup boundary. The other eight original identities passed in this baseline. The failure is intermittent; this does not mean all ten reproduced in the new run.

| NC35.0.2 partition | Baseline pass / fail / skip | Corrected pass / fail / skip | Original failing identities after correction |
|---|---|---|---|
| Root, mobile WebKit | 20 / 4 / 2 | 24 / 0 / 2 | 2/2 passed |
| `/nextcloud`, desktop WebKit | 24 / 2 / 0 | 26 / 0 / 0 | 4/4 passed |
| `/nextcloud`, mobile WebKit | 23 / 1 / 2 | 24 / 0 / 2 | 4/4 passed |

Every fresh failure snapshot showed a visible, fully loaded document, the correct target present in Files, the native default action registered and **`Viewer.file` already set**, while `#viewer` was absent. The Files action had delivered the request. The previously proposed FilesListVirtual scheduling patch was therefore not applied.

The Viewer service becomes available before its UI. A request arriving before UI mount is already present when its non-immediate `file` watcher is initialized, so no opening transition occurs. A separate late-mount path can also miss the DOMContentLoaded-only handler initializer. The [source correction](../scripts/diagnostics/nc35-viewer-startup/viewer-readiness.patch) gates `file`/`fileInfo` on handler readiness and initializes handlers once whether the DOM is still loading or already ready. Existing independent watchers and handler-registration order are retained.

## Evidence and scope

The actual installed Viewer asset was changed in exactly three AST regions. Its original handler callback, watchers, render code, imports and remaining methods are unchanged. The HTTP-served corrected asset was checked against its installed SHA-256:

- Original Viewer: `097a4ad44b6a50174f0f03d3ac71b9dc5dd5f3d957f4753692d32054e1bed890`.
- Corrected Viewer: `1165a89f397be16da8f4e4c7433bf4ae2459b0e532896a73af2389709fedec68`.
- Media Annotations bundle remains `6bb2565a7fd1154e7b19874fefc48b6b761c505a39294b41b6ba44a2de28538d`; Files/common assets are unchanged.

The [component proof](../scripts/diagnostics/nc35-viewer-startup/PROOF.md) exercises the real source/asset options, Viewer service and Vue 2.7.16. Original implementations each pass three and fail seven contracts; corrected implementations pass all ten, including readiness at dispatch, early/late requests, fileInfo and clearing a pending request. Both installed-production and captured-source Vue runtimes were checked. Independent review also checked aliases, file changes, cleanup and duplicate initialization.

The [opt-in Docker runner](../scripts/diagnostics/nc35-viewer-startup/README.md) preserves the supported deep links, assertions, 20-second Viewer timeout and original worker/retry settings. Nextcloud/MariaDB run in Docker; the WebKit profiles use the same native macOS engines as the original matrix. This is neither a new full NC33–NC35 matrix nor physical-device certification. The original matrix reports remain historical unmodified evidence.

The patch and builder are pinned to the reviewed local assets, rather than trusting a version label alone. Unknown inputs are rejected. This is a separately reviewed Viewer source patch, requiring normal upstream integration before distribution; rebuilding or installing the app package does not modify Nextcloud's bundled Viewer. No upstream issue/PR or release was published.

## Local checks and UI

`npm run test:local` passed: **142 unit tests, 14 tooling tests**, both TypeScript checks, ESLint, Stylelint and PHP syntax for 57 files. Failure diagnostics now include only booleans for pending Viewer path/fileInfo requests; private values remain excluded.

The integrated browser verified the corrected `/nextcloud` installation: native media opening, a fresh `/f/<id>` page load, annotation controls, Open/Done filters, a saved drawing and video annotations. No comment or review status was saved. A video click issued during the closing transition did not open the file; after confirming the completed Files view, its native action opened normally. This manual interaction is recorded separately from the automated zero-retry results.

## Artifacts and cleanup

- [Unmodified baseline](../build/acceptance/nc35-webkit-resolution-2026-11-16/baseline/manifest.json)
- [Original-ten identity comparison](../build/acceptance/nc35-webkit-resolution-2026-11-16/original-ten-baseline-comparison.json)
- [Corrected partitions and all ten identity results](../build/acceptance/nc35-webkit-resolution-2026-11-16/corrected/manifest.json)
- [Independent case/hash/cleanup verification](../build/acceptance/nc35-webkit-resolution-2026-11-16/verification.json)
- [Component/asset manifests and red/green logs](../build/acceptance/nc35-viewer-startup-proof-2026-11-16/)
- [Atomic application/restoration and served hashes](../build/acceptance/nc35-webkit-resolution-2026-11-16/served-asset-verification.json)
- [Local checks](../build/acceptance/nc35-webkit-resolution-2026-11-16/local-checks.log)
- [Integrated-browser screenshot](../build/acceptance/nc35-webkit-resolution-2026-11-16/integrated-browser-viewer-fixed.jpg)

The original Viewer asset was restored and its served hash verified before removing the owned test stack and volumes. Persistent previews, their Core files, media, comments and saved settings remain unchanged. No new commit, push, signing or publication was performed in this follow-up.
