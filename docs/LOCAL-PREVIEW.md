# Local Nextcloud previews and tests

**2026-12-23 23:02–23:05 +01:00** — Reconnected the original MariaDB volumes for NC34 and NC35 after matching the instance-specific appdata directories in the database with each retained Nextcloud installation. This resolves the [NC34 startup incident](REVIEW-ARCHITECTURE-AUDIT-2026-12-12.md). The preview helper also loads `.nextcloud/<compose-project-name>.yml` when present. On this workstation the local files for NC34 and NC35 pin their respective original database volumes as external volumes. Keep those local files with the previews. The NC35 database was backed up locally before updating Media Annotations from 0.9.4 to 0.9.13. No release or CI matrix change.

Use Docker Desktop and the exact Node.js version from `.nvmrc` (24.19.0).

```sh
NC_VERSION=34 RUN_BUILD=1 bash scripts/ci/start-preview.sh
NC_VERSION=33 bash scripts/ci/start-preview.sh
NC_VERSION=35 bash scripts/ci/start-preview.sh
```

| Server | Project | URL | Demo account |
|---|---|---|---|
| NC34 | `ma-nc34-preview` | http://localhost:18085 | `demo / Demo-NC34-2026` |
| NC33 | `ma-nc33-preview` | http://localhost:18084 | `demo / Demo-NC33-2026` |
| NC35 | `ma-nc35-preview` | http://localhost:18090 | `demo / Demo-NC35-2026` |

All use `admin / admin` in these local installations. Reuse these persistent projects for interactive work; do not replace them with temporary stacks for routine local checks. Automated CI images, matching core test refs, PHP support and ports come from `scripts/ci/nextcloud-versions.json`; additional local preview pins are in `scripts/ci/nextcloud-preview-versions.json`. Images are checked locally and pulled if missing. Persistent volumes are separate for each major. Starting one preview does not upgrade another. Use `stop` to retain the association between each database container and its anonymous MariaDB volume. Removing the container can break that association even when the Nextcloud files volume remains. `RUN_BUILD=1` builds once; subsequent starts can reuse the build.

NC35 uses the pinned official `35.0.2-apache` image and is included in the app's declared NC33–NC35 compatibility range. Activation no longer needs `NC_PREVIEW_FORCE_APP=1`. Its runtime pin remains in the preview configuration; the automated CI matrix remains NC33/NC34. See [NC35 verification](NC35-VALIDATION-2026-11-15.md) for the checks performed.

Override `NC_HTTP_PORT`, `NC_PREVIEW_USER`, `NC_PREVIEW_PASSWORD` and `COMPOSE_PROJECT_NAME` as needed. The demo image and video are uploaded only if missing. Preview rate limiting remains enabled; test runners use separate disposable `ma-test-*` instances with English test accounts.

Stop without deleting data:

```sh
NC_VERSION=34 NEXTCLOUD_IMAGE=$(NC_VERSION=34 node scripts/ci/nextcloud-version.mjs image) \
COMPOSE_PROJECT_NAME=ma-nc34-preview docker compose -f docker-compose.ci.yml stop
```

Do not run `down -v` against a preview unless you intentionally want to delete its data.

## Verification profiles

```sh
npm run test:local           # daily default: unit/static/PHP syntax, no Docker or browsers
npm run test:light           # explicit CI-style checks, both server majors
npm run test:compatibility   # Chromium/root/subpath and app/server upgrades
npm run test:full            # explicit complete matrix, or before x.x.0
```

`make test` and `make test-local` run the short local check. `make test-light`, `make test-compatibility` and `make test-full` explicitly start the respective Docker matrices. `npm test` remains frontend unit tests only. The local check runs frontend unit tests, both typechecks, lint/stylelint, tooling tests and PHP syntax; it performs no package build, Docker setup, browser matrix or upgrade tests. The commit hook runs frontend tests and static checks; it never starts Docker or a browser matrix.

### Local Firefox fallback on macOS

If native Playwright Firefox hangs during launch with sandbox/graphics errors,
run only Firefox through a local Linux Playwright server of the same version:

```sh
docker run -d --init --name ma-test-playwright \
  -p 127.0.0.1:18088:3000 -v "$PWD:/app:ro" -w /app \
  mcr.microsoft.com/playwright:v1.59.1-noble \
  node node_modules/playwright/cli.js run-server --port 3000 --host 0.0.0.0
PW_WORKERS=1 PW_FIREFOX_WS_ENDPOINT=ws://127.0.0.1:18088/ npm run test:full
docker rm -f ma-test-playwright
```

Loopback forwarding connects that browser to the disposable local Nextcloud
server. Chromium and WebKit keep using their native installations; in particular,
the Linux ARM Chromium build lacks the H.264 decoder needed by the MP4 fixtures.
The engine selection, assertions and expected skips stay the same.

Every profile builds/verifies one production runtime, checks PHP syntax and tooling, then runs isolated backend and browser checks. Missing servers, empty suites, failures, flaky browser results and unexpected skips fail. Browser failures are collected across all requested engines and paths before that phase fails. Full permits the two known iPhone element-fullscreen capability skips per server/path; those remain manual checks. Reports, versions, package hashes and per-step durations are under `build/acceptance/<profile>/`. Dirty-tree local evidence is development evidence only.

Nextcloud's PHPUnit harness deletes instance data, shares and file-cache mappings.
Never run it against a persistent preview. The app's test bootstrap requires
`MEDIAANNOTATIONS_TEST_ISOLATED=1`, which is set only by the isolated CI runners.
Do not set it for local previews. Local interactive checks use `npm run test:local`
and short checks against the preview. Start a disposable local test stack only
when the user explicitly requests isolated/destructive testing.

When explicitly authorized, backend-only diagnostics default to PHP 8.4/MariaDB, not Full:

```sh
NC_VERSION=34 bash scripts/ci/run-php-matrix.sh
NC_VERSION=33 NC_MATRIX_PHP_VERSIONS='8.4' NC_MATRIX_DATABASES=sqlite bash scripts/ci/run-php-matrix.sh
```

The matrix uses pinned published server code plus the matching release test harness, cached under `build/cache/`, and PHPUnit 11.5.57. `NC_MATRIX_TEST_SOURCE` and `NC_MATRIX_PHPUNIT` provide cached alternatives. PHP CLI images are reused across server majors. Only requested databases start. Preview volumes are never used.

`docker-compose.ci.yml` is the canonical stack and requires an explicitly selected `NEXTCLOUD_IMAGE`. The optional `docker-compose.yml` is a development bind-mount override, loaded with `COMPOSE_FILE=docker-compose.ci.yml:docker-compose.yml`; it is not a second standalone stack. Prefer the preview helper for normal work.
