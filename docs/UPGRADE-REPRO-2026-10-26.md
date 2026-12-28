# One targeted upgrade reproduction — 2026-10-26

**Result: the reported Loading loop was not reproduced.** Exactly one isolated Nextcloud 33.0.9 → 34.0.4 server upgrade was performed, using the integrated Media Annotations 0.9.4 runtime on both versions. No browser/database matrix and no repeated attempts were run.

## Scenario and observations

1. Install NC33 with MariaDB in a fresh, disposable Compose project.
2. Upload an image; create a public share, root comment, reply and point drawing. Set review approval, responsible editor and explicit per-share settings.
3. Open the authenticated NC33 sidebar in Chromium and add another comment through the composer. Check the existing comments through the API and in the internal/public sidebars; save screenshots.
4. Replace the server container with NC34, keeping the same database and data volume. Nextcloud's image entrypoint performs the server upgrade. Confirm version 34.0.4 and no pending database upgrade.
5. Verify the same file/comment IDs, root/reply/drawing data, the browser-created comment and working internal/public sidebars. Both UI checks passed; recorded annotation endpoint responses were successful.
6. Run the existing preservation check for review status, editor, approval metadata, per-share settings and deletion receipts. It passed, including cascading self-deletion with share moderation disabled.
7. Remove only this run's temporary containers, network and volume.

This does not establish that the user's installation is unaffected. It does not cover an older Media Annotations runtime, different plugins/proxies/caches or a later Nextcloud major. The user's reported issue stays open until its own failing request/log evidence identifies the cause. No speculative application fix was made.

## Reusable, focused command

With Node 24.19.0, Docker running, a built app bundle and both pinned Nextcloud images already present:

```sh
bash scripts/ci/reproduce-server-upgrade.sh
```

The script refuses to download missing server images, uses a disposable `ma-test-loading-upgrade-*` project, and cleans that project on exit. Each browser check has a 90-second deadline; server readiness waits are bounded at 120 seconds. It does not touch preview data or start the full matrix.

## Docker cleanup

- Removed unused regenerable BuildKit cache: Docker reported 12.81 GB before, zero afterwards.
- Removed eight unused PHP test-image tags belonging to this project (`ma-php:8.2–8.5`, `ma-nc33-php:8.2–8.5`).
- Docker's image-size total decreased from 16.64 GB to 12.06 GB. Cache/image totals can share layers and are not added as a claimed physical-disk saving.
- Retained all existing data volumes, pinned NC33/NC34 images needed by this check, and other projects' containers/services.
- Automatic approval rejected a broader prune combined with stopping an unrelated service. The narrower cache/project-image cleanup succeeded. Stopping the unrelated `rheingerechnet-web-1` restart loop was separately requested from the user; no such stop is included in this report.

## Evidence

Generated local artifacts are under `build/upgrade-repro-2026-10-26/`:

- `run.log`, `compose.log`, `nextcloud.log`
- `nc33.json`, `nc34.json`
- `before-ui.json`, `after-ui.json`
- `before-internal.png`, `before-public.png`, `after-internal.png`, `after-public.png`
- `docker-before.txt`, `docker-after.txt`, cleanup logs

`state.json` contains the disposable share/receipt state and is intentionally not committed.
