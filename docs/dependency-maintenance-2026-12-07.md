# Dependency maintenance — 2026-12-07T13:19:12+01:00

Application version tested: `0.9.13`. Base Git commit: `918b3e4fc334c88d5f1ab87799410d0fde34705c`. All results below test that commit with the local dependency and version changes described here; this is an unpublished working tree at test time.

## Changes

- `node_modules/create-ecdh`: 4.0.4 → 4.0.5.
- `node_modules/create-ecdh/node_modules/bn.js`: 4.12.3 → 4.12.5.
- `node_modules/cross-spawn`: 7.0.6 → 7.1.2.
- `node_modules/dompurify`: 3.4.17 → 3.5.1.
- `node_modules/http-proxy-middleware`: 2.0.10 → 2.0.12.
- `node_modules/minimatch`: 11.0.8 → 11.0.10.
- `node_modules/terser`: 5.46.1 → 5.51.4.
- `node_modules/webpack-dev-middleware`: 7.4.5 → 7.4.6.
- `node_modules/websocket-driver`: 0.7.5 → 0.8.3.
- `node_modules/websocket-extensions`: 0.1.4 → 0.3.0.
- `node_modules/ws`: 8.22.0 → 8.23.1.

## Verification

| Check | Start (Europe/Berlin) | Finish (Europe/Berlin) | Exit code |
| --- | --- | --- | --- |
| local | 2026-12-07T13:16:19+01:00 | 2026-12-07T13:16:41+01:00 | 0 |
| build | 2026-12-07T13:16:41+01:00 | 2026-12-07T13:16:46+01:00 | 0 |

Initial npm audit before the cache follow-up: low=6, moderate=12, high=0, critical=0. Counts include transitive advisory propagation.

Initial remaining advisories originated in Elliptic and the old Glob dependency of the ESLint cache tooling. The follow-up below removes the Glob chain after checking the required cache API and testing persistence. No high or critical npm findings remain. The app compatibility range and bundle budgets are unchanged.

No production database was used. No existing local project checkout was modified. Browser/production acceptance was not part of this dependency-only check. Remote CI and GitHub alert resolution are checked after pushing, and are not represented by these local results.

## Validated cache follow-up — 2026-12-07T13:23:23+01:00

Version tested: 0.9.13. Base commit: `4fca840f599ab81ed98e243f61dba921ab201c50`, with the local cache override. Require flat-cache 4.0.1 for file-entry-cache versions below 8. The required synchronous API is retained, and this removes rimraf/Glob from the lint cache chain without migrating the ESLint configuration.

| Check | Start (Europe/Berlin) | Finish (Europe/Berlin) | Exit code |
| --- | --- | --- | --- |
| cached-lint-1 | 2026-12-07T13:22:36+01:00 | 2026-12-07T13:22:38+01:00 | 0 |
| cached-lint-2 | 2026-12-07T13:22:38+01:00 | 2026-12-07T13:22:39+01:00 | 0 |
| local | 2026-12-07T13:22:39+01:00 | 2026-12-07T13:22:52+01:00 | 0 |
| build | 2026-12-07T13:22:52+01:00 | 2026-12-07T13:22:55+01:00 | 0 |

Cold and warm cached lint, the local profile and production build passed. Final npm audit: six low propagated findings from the single unpatched Elliptic dependency chain; no moderate, high or critical findings remain.
