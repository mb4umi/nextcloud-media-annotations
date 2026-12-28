# NC35 support verification — 2026-11-15

The app now declares Nextcloud 33–35 support (`max-version="35"`). PHP 8.2 remains permitted for NC33/NC34; NC35 enforces its own PHP 8.3 minimum. The app version remains 0.9.4 with this change recorded under Unreleased.

## Existing GitHub work

[PR #2](https://github.com/mb4umi/nextcloud-media-annotations/pull/2), branch `feature/nc35-compatibility`, already declared NC35 support but had not been merged into `master`. Its [compatibility commit](https://github.com/mb4umi/nextcloud-media-annotations/commit/251896abb28a09239a4b2a213e0837f243bf8618) records NC35.0.2/PHP 8.4.27 verification of video timestamps/seek, approvals, exports, image feedback, admin settings and public file shares. The later compact-card/cache changes in that PR are separate from this support declaration and were not included here.

The PR's [CI run](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/41138327721) never started its runtime job: GitHub's check annotation reports failed account payments or a spending limit. It provides no application test result.

## Current master verification

Base: `348da43`, plus this manifest/documentation change. Runtime: existing persistent `ma-nc35-preview`, official `nextcloud:35.0.2-apache`, NC35.0.2, PHP 8.5.12, MariaDB 10.11. Used Node 24.19.0 from `.nvmrc`.

- `npm run test:local`: passed 138 unit tests in 24 files, both typechecks, ESLint with zero warnings, Stylelint, eight tooling tests and PHP syntax for 57 files.
- `NC_VERSION=35 RUN_BUILD=1 bash scripts/ci/start-preview.sh`: production build passed, deployed into the existing preview and ran `app:enable` without `--force`. Nextcloud reported no pending upgrade or maintenance mode.
- Nextcloud's installed `IAppManager::isAppCompatible` returned `true` for the deployed manifest with minimum 33 and maximum 35.
- Five existing Chromium smoke tests passed in 21.1 seconds, with one worker and zero retries: internal Viewer/sidebar opening; public guest comment and receipt-based deletion; password authentication and password rotation; image drawings after close/reopen; replies, Done filtering and deleted-reply visibility.

Browser checks used a separate `NC35-validation-2026-11-15.png` fixture under the existing demo account. Existing preview media, comments and saved app settings were preserved. Initial browser launches were blocked by a missing Playwright Chromium binary; installing the matching browser resolved setup before the successful run.

```sh
NC_BASE_URL=http://localhost:18090 \
NC_USERNAME=demo NC_PASSWORD=Demo-NC35-2026 \
NC_MEDIA_FILE=NC35-validation-2026-11-15.png \
NC_PUBLIC_SHARE_PATH=/NC35-validation-2026-11-15.png \
NC_TEST_PROVISIONED=1 PW_WORKERS=1 \
node scripts/run-e2e-smoke.mjs --project chromium \
  --grep 'opens a media file|public share entry mounts|password share APIs|saved image drawings|accepted threads keep'
```

The automated CI profiles and pinned NC33/NC34 matrix remain unchanged. This focused NC35 check does not establish the full browser/PHP/database matrix or an NC34 → NC35 server upgrade. No disposable stack, full matrix, tag, release or App Store publication was performed.
