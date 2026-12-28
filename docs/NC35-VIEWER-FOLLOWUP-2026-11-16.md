# NC35 Viewer follow-up — 2026-11-16

The ten NC35 WebKit failures in the [full matrix](FULL-VALIDATION-2026-11-16.md) remain unresolved. This follow-up adds regression coverage and a tested Nextcloud Core patch candidate; it does not turn the earlier matrix green.

Later the same day, the [targeted Viewer investigation](NC35-WEBKIT-FIX-2026-11-16.md) reproduced the browser symptom, distinguished it from the Files hypothesis and verified a separate Viewer startup correction against all ten identities. This document preserves the earlier diagnostic stage; its Files patch was not used for that correction.

## Live checks

The smallest existing media-opening test passed once on the persistent NC35 preview with mobile WebKit (one test, six seconds, zero retries). The integrated browser also opened an existing file by its native Files action and by `/f/<id>`, then displayed the Annotations sidebar, review-status control, existing comments and Open/Done filters. No comment or review status was changed. Neither check reproduced the original failure; no repeated attempts were used to manufacture a failure or a pass.

The integrated browser check is Chromium UI evidence, not WebKit certification. The targeted WebKit check used the preview's root installation, whereas eight original failures used `/nextcloud` and two affected other root workflows. These results do not replace any failed matrix case.

## App regression coverage

[`test/tooling/bundle.test.mjs`](../test/tooling/bundle.test.mjs) now compiles the actual app bootstrap with its production webpack configuration and the real Files SDK. Four contexts cover root/subpath installations and registration before/after DOM readiness. They verify that the native Viewer action and shared registry retain their identity, app actions do not become default actions, sidebar registration succeeds, and the supported Files deep-link URL stays intact. The public action's real registration function is exercised separately because public and authenticated bootstraps are mutually exclusive.

These tests constrain app registration behavior; jsdom does not reproduce Nextcloud's entire Files/Viewer bootstrap. The existing real-SDK SVG validation test remains in place to cover removal of the optional Node stream adapter.

The deep-link helper also attaches a small, read-only diagnostic snapshot if the unchanged 20-second Viewer assertion fails: document readiness/visibility, Viewer API availability, Files action identifiers/default flags and, when accessible, primitive FilesListVirtual route/list state. It makes no additional request and performs no fallback click or retry. Cookies, tokens, node objects, file names, page text and full URLs are excluded. Regression tests cover missing internals, private-field exclusion and failure of the diagnostic itself without replacing the original assertion error.

## Core scheduling proof and candidate

The installed NC35.0.2 Files component and [upstream source](https://github.com/nextcloud/server/blob/v35.0.2/apps/files/src/components/FilesListVirtual.vue) only process open queries after non-immediate watcher transitions. There is no initial call on mount, and the empty/nonempty watcher misses a target that arrives in an already populated list. The focused proof preserves the actual component methods/watchers and the installed Vue 2.7.16 runtime, while isolating rendering, stores and external dependencies.

| Implementation in the component fixture | Pass | Fail |
|---|---:|---:|
| Actual installed Core options | 9 | 8 |
| Original upstream v35.0.2 source | 9 | 8 |
| Source patch candidate | 17 | 0 |

Covered contracts include preloaded nodes, an initially empty list, late route/target availability, simultaneous route and list updates, node refresh, a new explicit open intent, switching A → B → A, pending/rejected actions, details-only and selection-only routes, and folder/download fallback. The original implementation also dispatches twice when route and nodes become ready in the same Vue flush. Independent review found a stale rejection race and a duplicated sidebar call in the first candidate; both now have regression cases in the expanded proof.

The [diagnostic scripts and patch](../scripts/diagnostics/nc35-files-open/README.md) make this proof reproducible without changing a live Core installation. The candidate processes initial queries, watches one combined route/target-availability key and prevents duplicate dispatch for the same intent. Per-intent identity prevents an older rejected action from resetting a newer opening of the same file. It is an experimental upstream proposal requiring full Core integration testing.

**Proven:** the supplied component states expose a Core scheduling gap. **Unproven:** whether those states caused the ten recorded browser failures, and whether this candidate fixes those failures. No app workaround or installed Core modification has been applied.

## Evidence

Local artifacts are retained under [`build/acceptance/nc35-viewer-fix-2026-11-16`](../build/acceptance/nc35-viewer-fix-2026-11-16/): the targeted browser log, local checks, UI screenshot, source manifests, original failing component evidence and patched component evidence. Large captured vendor bundles and generated fixtures remain ignored build artifacts.

The earlier 33-combination backend and six upgrade results are unchanged. Those matrix runs tested app 0.9.4 plus the size reductions; preparing version 0.9.12 does not relabel them as clean-commit evidence for the new version. Persistent preview volumes and existing media/comments/settings were preserved. The user subsequently authorized committing and pushing version 0.9.12; publishing/signing is a separate step.
