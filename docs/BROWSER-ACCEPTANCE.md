# Nextcloud 33/34 verification

The selected profile is shared by local runners and GitHub Actions. Both majors support PHP 8.2–8.5 per the [official PHP compatibility table](https://github.com/nextcloud/server/wiki/Releases-and-PHP-versions). Server patches and core test refs are pinned in `scripts/ci/nextcloud-versions.json`.

| Profile | Backend | Browsers and paths | Upgrade checks |
|---|---|---|---|
| Light | All app PHPUnit tests; PHP 8.4/MariaDB on NC33 and NC34 | Chromium `@smoke`, root, both majors | None |
| Compatibility | Same backend as Light | Chromium `@smoke` + `@acceptance`, root and `/nextcloud`, both majors | App 0.9.1 → current on both; NC33 → NC34 |
| Full | PHP 8.2–8.5 × SQLite/MariaDB/PostgreSQL × both majors (24 combinations) | Five profiles × two paths × both majors (20 combinations) | Compatibility plus legacy 0.8.7 chain |

Every profile includes frontend unit tests, both TypeScript checks, zero-warning ESLint, Stylelint, PHP syntax, tooling regression tests and deterministic packaging. Full is only run explicitly or before x.x.0. `npm run release:check` alone does not run server matrices.

Use `npm run test:light`, `npm run test:compatibility` or `npm run test:full`. See [local setup](LOCAL-PREVIEW.md). Optional `npm run e2e:smoke` / `e2e:acceptance` target an already provisioned disposable server via `NC_BASE_URL` and `NC_USER_POOL`. Optional local commands explicitly skip unreachable servers; orchestrated profiles and CI fail instead.

Coverage includes actual Files/Viewer integration, password shares, guest names/receipts, saved drawing pixels, close/reopen lifecycle, threaded completion/deletion, internal/public video timestamps, keyboard focus, request failures/delays, file switching, public moderation, review version isolation, editor notifications and folder reviews. The browser-independent API integration runs once per server major, rather than once per browser/path.

Reports retain server/PHP/Node versions, selected profile, commit, dirty state, archive hashes and timings. Browser reports include screenshots/traces and structured skip counts. Empty, failed, flaky or unexpectedly skipped suites are rejected. Only Full's two documented iPhone element-fullscreen skips per server/path are allowed; physical-device fullscreen remains a manual gate. CI retains reports for 14 days. Use disposable accounts because traces can contain session data.

Browser engines are Playwright-pinned builds. WebKit is engine coverage rather than certification of released Safari. Device profiles emulate viewport/touch/user agent. Physical iOS/Android keyboards and OS-native fullscreen, released Safari/Edge, dark/high-contrast themes and screen readers remain manual release checks.

## Historical evidence (earlier source and bundles)

The following dated records describe earlier NC33-only source states. They do not certify 0.9.2 and their old test totals/warnings are not current requirements.

## Local acceptance evidence — 10 October 2026

The final runs used Nextcloud 33.0.9, PHP 8.4.26, MariaDB 10.11, Node.js 24 and pinned Playwright 1.59.1. Four independent test accounts/workers ran without retries. The tested production bundle matches the runtime ZIP and tar packages.

| Profile | Root passed | `/nextcloud` passed | Skipped per path |
|---|---:|---:|---:|
| Chromium | 16 | 16 | 0 |
| Firefox | 16 | 16 | 0 |
| WebKit | 16 | 16 | 0 |
| Pixel 7 / Chromium | 16 | 16 | 0 |
| iPhone 13 / WebKit | 14 | 14 | 2 |
| Total | 78 | 78 | 2 |

Across both paths: **156 passed, four capability skips, zero failures and zero flaky cases**. The four skips are image/video element-fullscreen checks on the iPhone profile. They remain manual real-device release gates. Saved-drawing tests also require painted pixels, not only an existing canvas; selected desktop/mobile screenshots were inspected for geometry and control overlap.

Local reports and screenshots are retained in `build/acceptance/root/` and `build/acceptance/subpath/`; open each `playwright-report/index.html`. Structured evidence and package hashes are in `build/acceptance/validation.json`. These generated artifacts are ignored by Git and can be recreated with the commands above.

The final frontend suite passes 87 tests with fresh dependencies and pinned Vitest 4.1.11. Source/browser TypeScript checks, Stylelint, PHP syntax (42 files), production build and package integrity checks pass. ESLint retains 88 JSDoc warnings with zero errors; Webpack retains three bundle/performance warnings.

The complete PHP/database matrix was also executed locally against fresh Nextcloud 33.0.9 installations, using the official stable33 core test harness and PHPUnit 11.5.57:

| PHP runtime | SQLite | MariaDB 10.11 | PostgreSQL 17 |
| --- | --- | --- | --- |
| 8.2.34 | 22 tests / 139 assertions | 22 / 139 | 22 / 139 |
| 8.3.35 | 22 / 139 | 22 / 139 | 22 / 139 |
| 8.4.26 | 22 / 139 | 22 / 139 | 22 / 139 |
| 8.5.11 | 22 / 139 | 22 / 139 | 22 / 139 |

All twelve combinations pass: **264 test executions, 1,668 assertions, zero failures/errors/skips**. Individual JUnit files, installation/test logs and `results.json` are retained in `build/acceptance/php-matrix/`. The local runner and CI explicitly set the core bootstrap's relative `CONFIG_DIR`, require JUnit output and fail on an empty suite; `NEXTCLOUD_CONFIG_DIR` alone does not select the PHPUnit configuration. Matrix databases are separate from the persistent interactive preview.

GitHub Actions has not been dispatched in this session. Physical-device typing/fullscreen and the remaining accessibility/browser checks still require release verification. No release was published.


## Public-share regression follow-up — 10 October 2026

On small displays, the public sidebar now includes a contained image preview so selected drawing points remain exposed instead of sitting behind the drawer. Tests check the painted surface and hit-test a drawing coordinate to detect occlusion.

Saved guest image drawings previously followed the annotation button's early overview anchor, which could be a clipped avatar. Drawings now resolve the active Viewer media independently. The public drawer reattaches to recreated Viewer hosts and restores an open sidebar across file close/reopen; its button upgrades its anchor without resetting an open drawer. The drawer reserves the native Viewer header, keeping the mobile file-close control reachable.

Four new anonymous cases cover saved point/rectangle/freehand pixels remaining visible over several lifecycle polls, and two file close/reopen cycles plus explicit sidebar button reopening without page navigation. All 20 new case/profile combinations pass under `/nextcloud`, with no skips or retries. The complete root browser suite on the updated bundle passes **98 cases**, with two explicit iPhone element-fullscreen capability skips and zero failures/flaky cases. Across the full root suite and focused subpath suite: **118 passed / two skips**, including all **40 new regression checks** (four cases × five profiles × two paths), without retries. Reports are retained in `build/acceptance/public-fix/root/` and `build/acceptance/public-fix/subpath/`.

The frontend suite now passes **89 tests**. Source and browser TypeScript checks, ESLint (zero errors; 88 existing warnings), Stylelint, production build and runtime package integrity checks pass. Backend code is unchanged by this follow-up, so the preceding twelve-combination PHP evidence remains applicable. Earlier browser tables describe the earlier bundle; current follow-up reports and hashes are recorded separately in `build/acceptance/validation.json`.

The final browser checks use a separate disposable server with the documented CI rate-limit setting. Test accounts explicitly use English (`NC_TEST_LANGUAGE=en` when provisioning), matching the accessibility locators; interactive preview accounts keep their language preferences. An initial broad run against the interactive preview hit anonymous POST limits (HTTP 429) and was stopped; it is not acceptance evidence. The preview retains normal rate limiting and the user’s data. Reload an already-open public page once to load the updated assets; subsequent file close/reopen cycles require no page refresh.
