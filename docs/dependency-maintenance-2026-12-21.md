# Dependency maintenance — 2026-12-21T18:46:26+01:00

Application version tested: `0.9.13`. Base Git commit: `130c88c8a1d92ce1c4c8c40d6a4c4f4d949dc420`. All results test that commit with the local dependency and version changes below; the tree was unpublished at test time.

## Changes

- `node_modules/@nextcloud/eslint-plugin/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/@nextcloud/event-bus/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/@typescript-eslint/typescript-estree/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/builtins/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/css-loader/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/eslint-compat-utils/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/eslint-plugin-jsdoc/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/eslint-plugin-n/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/eslint-plugin-vue/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/is-bun-module/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/semver`: 6.3.1 → 6.3.2.
- `node_modules/stylelint-config-recommended-vue/node_modules/semver`: 7.7.4 → 7.8.6.
- `node_modules/vue-eslint-parser/node_modules/semver`: 7.7.4 → 7.8.6.

## Verification

| Check | Start (Europe/Berlin) | Finish (Europe/Berlin) | Exit code |
| --- | --- | --- | --- |
| local | 2026-12-21T18:44:39+01:00 | 2026-12-21T18:45:02+01:00 | 0 |
| build | 2026-12-21T18:45:02+01:00 | 2026-12-21T18:45:07+01:00 | 0 |

160 Vitest tests passed; the local profile also passed tooling tests, type checks, lint/stylelint and PHP syntax checks.

Final npm audit: low=6, moderate=0, high=0, critical=0. Counts include transitive advisory propagation.

The remaining low findings are the propagated Elliptic dependency chain, without a patched release. App compatibility, application version and bundle budgets are unchanged.

No production database was used. Existing local project checkouts were untouched. Browser/production acceptance was not part of this dependency-tooling check. GitHub alert resolution and any remote CI are checked after pushing and are not represented by these local results.
