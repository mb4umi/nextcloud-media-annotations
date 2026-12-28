# Dependency maintenance

Recorded 2026-12-28T13:15:04+01:00. Tested version 0.9.13 at `d8d84049bff8622abaf86a2d3e1085f4c578e082` with the local dependency changes below.

Upgrade axios to 1.23.0, parse5 to 8.1.1 and postcss-selector-parser 7 to 7.2.1. Override domutils for htmlparser2 8 in the Stylelint toolchain with 4.1.2.

- `node_modules/axios` 1.20.0 → 1.23.0
- `node_modules/cssesc` 3.0.0 → —
- `node_modules/dom-serializer` 2.0.0 → 3.2.0
- `node_modules/dom-serializer/node_modules/domelementtype` — → 3.0.0
- `node_modules/dom-serializer/node_modules/domhandler` — → 6.0.1
- `node_modules/dom-serializer/node_modules/entities` — → 9.0.0
- `node_modules/domutils` 3.2.2 → 4.1.2
- `node_modules/domutils/node_modules/domelementtype` — → 3.0.0
- `node_modules/domutils/node_modules/domhandler` — → 6.0.1
- `node_modules/parse5` 8.0.0 → 8.1.1
- `node_modules/parse5/node_modules/entities` 6.0.1 → 9.0.0
- `node_modules/postcss-modules-local-by-default/node_modules/postcss-selector-parser` 7.1.6 → 7.2.1
- `node_modules/postcss-modules-scope/node_modules/postcss-selector-parser` 7.1.6 → 7.2.1
- `node_modules/proxy-from-env` 2.1.0 → —
- `node_modules/stylelint-scss/node_modules/postcss-selector-parser` 7.1.6 → 7.2.1
- `node_modules/stylelint/node_modules/postcss-selector-parser` 7.1.6 → 7.2.1

## Verification

| Start | Finish | Check | Exit code |
| --- | --- | --- | --- |
| 2026-12-28T13:14:10+01:00 | 2026-12-28T13:14:34+01:00 | `npm run test:local` | 0 |
| 2026-12-28T13:14:34+01:00 | 2026-12-28T13:14:39+01:00 | `npm run build` | 0 |

This lockfile passed the npm ci dry run between 2026-12-28T13:14:27+01:00 and 2026-12-28T13:14:29+01:00.

npm audit on the updated lockfile reported 6 findings (6 low). On Node 24.19.0, HTML text extraction and RSS parsing passed at 2026-12-28T13:14:20+01:00. Elliptic still has no patch.
