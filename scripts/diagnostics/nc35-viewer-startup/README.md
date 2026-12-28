# NC35 Viewer startup browser diagnostic

This is opt-in local diagnosis, with no default npm/CI integration. It uses one explicitly authorized, isolated `ma-test-nc35-webkit-resolution-*` Docker Compose project. Persistent preview projects and their volumes/media/settings are never selected. Setup, app installation and browser runs do not automatically apply a Core patch.

Use Node 24.19.0, installed repository dependencies/browser engines, Docker Desktop, and a staged app runtime in `build/sign/mediaannotations`. Run from the repository root. A new setup requires explicit authorization for isolated local tests under `AGENTS.md`; do not use this tool for routine interactive preview work.

## Fresh setup and baseline

```sh
export NC35_VIEWER_TEST_OUTPUT="$PWD/build/acceptance/nc35-viewer-startup/$(date +%Y%m%d-%H%M%S)"
node scripts/diagnostics/nc35-viewer-startup/run-browser.mjs setup
node scripts/diagnostics/nc35-viewer-startup/run-browser.mjs run baseline all
```

`NC35_VIEWER_TEST_OUTPUT` must be an absolute path below this repository's ignored `build` directory. If omitted for `setup`, a fresh timestamped capture directory is created and printed; export that exact directory before later commands. No generated state, runtime copies, reports or configuration are written beside these tracked scripts.

The server image is NC35.0.2 with MariaDB 10.11, and port 18086 is used unless `NC_HTTP_PORT` is set before setup. The setup mirrors `scripts/ci/run-browser.mjs`, including its browser-independent API control. Nextcloud/MariaDB run in Docker; Playwright uses the same native macOS WebKit engines as the original matrix. This does not claim that the browser engine itself runs inside Docker.

## Reuse the existing diagnostic stack

The capture directory contains `stack.json`, recording the exact owned Compose project and port. It must be reused for diagnosis and subsequent verification. In particular, the 2026-11-16 investigation's existing state remains compatible:

```sh
export NC35_VIEWER_TEST_OUTPUT="$PWD/build/acceptance/nc35-webkit-resolution-2026-11-16"
# Do not run setup again for this already existing stack.
node scripts/diagnostics/nc35-viewer-startup/run-browser.mjs run corrected all
```

Apply a separately reviewed correction before running a new verification label. `install-runtime` optionally copies a newly staged app runtime and runs its upgrade. It does not rebuild app assets, patch Core, alter assertions, or change preview installations.

## Explicit Viewer correction and restoration

First prepare the exact original/patched Viewer assets and manifest with the separate [component proof tools](PROOF.md). These produce local diagnostic assets only; they are never included in the app package or installed automatically.

```sh
export NC35_VIEWER_PROOF_DIR="$PWD/build/acceptance/nc35-viewer-startup-proof-2026-11-16"
node scripts/diagnostics/nc35-viewer-startup/run-browser.mjs apply-viewer
node scripts/diagnostics/nc35-viewer-startup/run-browser.mjs run corrected all
# Restore the captured original before finishing the investigation:
node scripts/diagnostics/nc35-viewer-startup/run-browser.mjs restore-viewer
```

Both explicit mutation commands require the existing recorded owned stack and an absolute `NC35_VIEWER_PROOF_DIR` below this repository's `build` directory. The capture must contain `viewer-main.original.mjs`, `viewer-main.patched.mjs` and `asset-manifest.json`. The original SHA-256 is pinned to the reviewed NC35.0.2 asset, and the patched file must match the manifest. An unknown installed Viewer hash is rejected rather than overwritten. Matching already-installed assets are an idempotent no-op.

The replacement uses a temporary file next to the target followed by atomic rename, with mode 0644 and owner/group `www-data`. Structured Docker arguments carry paths and hashes; no shell interpolation is used. Both source and installed hashes are checked inside the container as well. `viewer-operations.json` records successful apply/restore operations in the capture directory. Only `apps/viewer/js/viewer-main.mjs` in the owned isolated stack is selected; the Files/common/app bundles and all persistent previews remain outside this operation.

## Selection and evidence

`run LABEL all` executes the three original failing partitions sequentially: root mobile-WebKit, `/nextcloud` desktop-WebKit, and `/nextcloud` mobile-WebKit. Each selects the complete 26-case suite so preceding tests and workload remain represented: **78 logical cases**, with exactly four permitted element-fullscreen capability skips. An existing output label is rejected, preserving earlier evidence.

`run LABEL ten` selects only the original 2+4+4 failing titles. Their identities were checked against Playwright's test listing. These ten have no allowed skips. Use `all` for the correction verification when the new baseline fails additional cases in the same partitions; do not silently count such newly failing cases as members of the original ten.

Both selections preserve two workers, zero retries, supported file deep links and the original test assertions/timeouts. Before each partition the image/video fixture IDs are deleted/recreated exactly as in the standard runner. Test actors remain e2e1/e2e2, with the same image and video fixtures. Generated Playwright configuration changes only artifact destinations.

Each manifest records the actual installed server/app versions, commit/dirty state, Core Files/common/Viewer and app-bundle hashes, group statistics, and the explicit results of each original-ten identity. Viewer asset hashes distinguish a Core correction from an app change. Reports/traces and limited failure-only diagnostics stay in the capture directory; they may contain test-session data and must be redacted before sharing excerpts.

The 2026-11-16 reproduction baseline has seven failures sharing the same missing-Viewer symptom: two belong to the original ten identities, while five are additional cases. The other eight original identities passed in that baseline. A passing case there is not evidence that it was previously fixed, and a full-suite pass after a candidate must not be described as ten original failures all reproduced before the correction. Preserve both identity mapping and complete partition totals.

## Cleanup

```sh
node scripts/diagnostics/nc35-viewer-startup/run-browser.mjs cleanup
```

`run` deliberately leaves the owned stack available for diagnosis. The caller must execute `cleanup` when the investigation finishes; it removes only the recorded diagnostic project/volumes and marks the state as cleaned. A completely passing baseline is a non-reproduction, not a reason to rerun blindly or declare a speculative fix successful.
