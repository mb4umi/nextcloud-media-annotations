# Viewer readiness component proof and diagnostic asset

This manual diagnostic complements the [Docker/browser runner](README.md). It does not run in default tests/CI, fetch sources, invoke Docker, modify an installation or inject code into Media Annotations. Vendor files and generated fixtures stay below the ignored `build` directory.

## Captured behavior

NC35's installed Viewer service can receive `open({ path })` before its UI mounts. The UI's original `file`/`fileInfo` watchers are non-immediate, so that existing service value produces no opening transition. Separately, mounting after `DOMContentLoaded` misses the original handler-registration callback.

The readable [source patch](viewer-readiness.patch) gates the existing `file` and `fileInfo` computed values until `isLoaded` becomes true. The existing independent watchers then process the current request after handlers are registered. It also initializes handlers once at DOM readiness, or immediately if loading already finished. It introduces no polling, fallback click, timeout increase, immediate watcher, combined request sequencer or Files-app patch.

## Inputs and capture

Use Node 24.19.0 and repository dependencies. Set `NC35_VIEWER_PROOF_DIR` to an **existing absolute directory below this repository's ignored build directory**. The investigation's existing capture is:

```sh
export NC35_VIEWER_PROOF_DIR="$PWD/build/acceptance/nc35-viewer-startup-proof-2026-11-16"
```

For a fresh capture, explicitly select an existing owned Nextcloud container and read these files into that directory:

```sh
# Set nc_viewer_container to the existing diagnostic Nextcloud container first.
mkdir -p "$NC35_VIEWER_PROOF_DIR"
docker exec "$nc_viewer_container" cat /var/www/html/apps/viewer/js/viewer-main.mjs > "$NC35_VIEWER_PROOF_DIR/viewer-main.original.mjs"
docker exec "$nc_viewer_container" cat /var/www/html/apps/viewer/js/viewer-main.mjs.map > "$NC35_VIEWER_PROOF_DIR/viewer-main.mjs.map"
docker exec "$nc_viewer_container" cat /var/www/html/apps/viewer/js/viewer-init.mjs.map > "$NC35_VIEWER_PROOF_DIR/viewer-init.mjs.map"
docker exec "$nc_viewer_container" cat /var/www/html/apps/viewer/js/previewUtils-BN_ed942.chunk.mjs.map > "$NC35_VIEWER_PROOF_DIR/previewUtils-BN_ed942.chunk.mjs.map"
docker exec "$nc_viewer_container" cat /var/www/html/dist/core-common.js > "$NC35_VIEWER_PROOF_DIR/core-common.js"
```

These are optional read-only capture commands; the scripts never perform them automatically. Inputs are pinned by SHA-256 in `capture.mjs`, including sourcemaps, their selected source contents, the installed Viewer asset and production Core runtime. Changed inputs are rejected before relying on minified aliases or Vue module 85471. Review changed sources before accepting another capture. A matching version label alone is insufficient.

## Prepare and test

```sh
NODE_ENV=production node scripts/diagnostics/nc35-viewer-startup/prepare.mjs
NODE_ENV=production node scripts/diagnostics/nc35-viewer-startup/build-asset.mjs
VIEWER_PROOF_VARIANT=baseline NODE_ENV=production node --test scripts/diagnostics/nc35-viewer-startup/probe.mjs
VIEWER_PROOF_VARIANT=readiness-fixed NODE_ENV=production node --test scripts/diagnostics/nc35-viewer-startup/probe.mjs
VIEWER_PROOF_VARIANT=asset-baseline NODE_ENV=production node --test scripts/diagnostics/nc35-viewer-startup/probe.mjs
VIEWER_PROOF_VARIANT=asset-fixed NODE_ENV=production node --test scripts/diagnostics/nc35-viewer-startup/probe.mjs
```

Expected results: both unchanged implementations **3 PASS / 7 FAIL**, exit 1; both corrected implementations **10 PASS / 0 FAIL**, exit 0. The baseline failures are intentional red contract checks. The default runtime is the exact installed production Core Vue module, version 2.7.16. Repeat with `VIEWER_PROOF_RUNTIME=sourcemap` to use Viewer's captured Vue 2.7.16 runtime source as an independent control; set `NODE_ENV=production` for that source runtime.

The ten contracts cover file requests before/after UI mount crossed with DOM loading/complete, initial fileInfo in both states, a file transition before handler readiness, a later fileInfo after a file request, close/cleanup, and clearing a pending request before readiness. The probe checks handler readiness **at dispatch time**, not only at the end. Original opening methods are observed at their network/media boundary; no real image or video is rendered in this component proof.

`prepare.mjs` applies the tracked source patch only inside an owned OS temporary directory outside Git. It extracts original/patched source options and the original Viewer service class; render, network/media, resize and three supported handler definitions are isolated. The large Vue and SFC copies remain generated capture outputs.

## Surgical asset control

`build-asset.mjs` produces `viewer-main.patched.mjs` through exactly three Acorn-selected edits in the hash-pinned original module. Original file/fileInfo watchers, imports, render functions, other methods, callback body and every other byte remain unchanged. `asset-manifest.json` records edit offsets and hashes for all untouched regions. The result parses as a complete module and has this pinned hash:

`1165a89f397be16da8f4e4c7433bf4ae2459b0e532896a73af2389709fedec68`

The original hash is `097a4ad44b6a50174f0f03d3ac71b9dc5dd5f3d957f4753692d32054e1bed890`. The original sourcemap supplies provenance but is not regenerated for the diagnostic asset. The builder does not install the asset; application to an isolated test stack and restoration/cleanup are explicit separate operations. Never treat this generated module as an app runtime package or silently patch a persistent preview.

The source and asset proofs constrain initialization behavior. Only the separately recorded Docker/browser A/B checks can establish that this correction resolves the real WebKit failure. Full upstream Viewer integration, including comparison startup and every third-party handler, is broader than these ten focused contracts.
