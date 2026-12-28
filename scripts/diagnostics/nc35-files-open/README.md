# NC35 Files open-query diagnostic

This opt-in diagnostic isolates a scheduling contract in Nextcloud 35.0.2's `FilesListVirtual`. It is not an app workaround or an installed Core fix. It has no npm default-test or CI integration, starts no containers/browsers, and performs no network requests.

The probe uses AST-selected options/methods from the captured production bundle and its actual Vue 2.7.16 runtime. A second baseline uses the original upstream SFC. The experimental candidate is maintained only in [upstream-source.patch](upstream-source.patch); `prepare.mjs` applies it to an owned OS temporary directory outside Git, then generates capture fixtures from the original and patched sources. Nothing is applied to Nextcloud or this repository's product code.

## Capture

Use Node 24.19.0 and existing repository dependencies (`npm ci`). Every command requires `NC35_PROOF_DIR` to be an **existing absolute directory**. Existing captures are under `build/acceptance/nc35-viewer-fix-2026-11-16/watcher-proof`; no vendor bundles or SFC copies are tracked here.

For an explicit fresh capture from the already running persistent preview:

```sh
export NC35_PROOF_DIR="$(pwd)/build/acceptance/nc35-viewer-fix-2026-11-16/watcher-proof"
mkdir -p "$NC35_PROOF_DIR"
docker exec ma-nc35-preview-nextcloud-1 cat /var/www/html/dist/files-main.js > "$NC35_PROOF_DIR/core-files-main.js"
docker exec ma-nc35-preview-nextcloud-1 cat /var/www/html/dist/core-common.js > "$NC35_PROOF_DIR/core-common.js"
curl --fail --location --silent --show-error \
  https://raw.githubusercontent.com/nextcloud/server/v35.0.2/apps/files/src/components/FilesListVirtual.vue \
  --output "$NC35_PROOF_DIR/FilesListVirtual.v35.0.2.vue"
```

These manual capture commands read Core files and download a public source file; they do not start/update a stack or modify installed Core. The scripts themselves never invoke Docker or fetch sources. For the existing capture, skip this block and set only the environment variable.

Accepted SHA-256 values are pinned before AST extraction, because minified aliases and module ID 85471 are specific to this reviewed capture:

| Input | SHA-256 |
|---|---|
| `core-files-main.js` | `e5e17971ca0a4e8efd7c7457b69df21b6970dfdbe7e7e5dcac4a53b33883b927` |
| `core-common.js` | `010112526e71f32114d97e8c340e629d5846414d4c9394d0262ef60e51c4d869` |
| `FilesListVirtual.v35.0.2.vue` | `82e0925266675457ec3e1172948562b2d0605a2602ab130172d5ff03a9a2ba08` |

Different inputs fail explicitly as an **unsupported capture**. Review changed Core sources and aliases before accepting another hash; the scripts do not guess compatibility. At the original capture date, `stable35` contained the same SFC bytes as `v35.0.2`; the reproducible input remains the pinned tag.

## Reproduce

From the repository root, with the absolute environment variable set:

```sh
node scripts/diagnostics/nc35-files-open/extract.mjs
node scripts/diagnostics/nc35-files-open/prepare.mjs
PROBE_VARIANT=installed-baseline node --test scripts/diagnostics/nc35-files-open/probe.mjs
PROBE_VARIANT=upstream-baseline node --test scripts/diagnostics/nc35-files-open/probe.mjs
PROBE_VARIANT=patched node --test scripts/diagnostics/nc35-files-open/probe.mjs
```

Expected result on the reviewed capture: **9 PASS / 8 FAIL** for each unchanged baseline (exit 1), with identical outcomes; **17 PASS / 0 FAIL** for the experimental candidate (exit 0). Baseline failures are intentional red contract checks, not a failure to launch the diagnostic. Evidence JSON and generated runtime/component fixtures are written only below `NC35_PROOF_DIR`. To preserve console output, redirect each command to a separate log there.

The contracts cover ready-at-mount and delayed nodes/route, a target arriving in a nonempty list, simultaneous updates without duplicate opening, new explicit open intents, selection-only behavior, details-only sidebar opening, folder/download-only router fallback, pending dispatch deduplication, stale A₁→B→A₂ rejection, current rejection retry and a `false` result followed by an explicit retry. Native `true` and silent `null` results consume an intent; `false` or rejection releases only the still-current intent. Rejection observers prevent unhandled test promises while returning the original method promises.

The candidate uses one primitive query-key watcher and initial mount processing, without a deep node watcher, timeout poller or delayed file click. Query deduplication covers sidebar/router side effects; action-intent object identity protects newer pending requests from older rejections.

## Limits

Real scheduling and open-query/file methods are exercised with the real production Vue runtime. Template rendering, full application `setup`, network/store assembly, hotkeys, logging and action/sidebar/router I/O are isolated at their interfaces. Sidebar and router calls are asserted; no real media viewer is opened by this test.

The proof establishes a Core gap for supplied component states. It does **not** prove those states caused the ten NC35 WebKit matrix failures, and passing this fixture does not certify a live Core fix. Default actions or the sidebar becoming available only after mount remain unverified integration cases. The proposal needs upstream integration review and Core/browser tests, including `tests/playwright/e2e/files/router-query.spec.ts`. No issue, PR, installation patch or app monkeypatch is created by this diagnostic.
