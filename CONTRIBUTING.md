# Contributing

## Development setup

- Node.js 24 (`nvm use`)
- Nextcloud 33 or 34 with PHP 8.2–8.5, or Nextcloud 35 with PHP 8.3–8.5 (see `appinfo/info.xml` and the acceptance matrix; NC35 is verified separately in its persistent preview)

### Install dependencies

```bash
npm ci
```

### Build

```bash
npm run build
```

### Lint & tests

```bash
npm run lint
npm run stylelint
npm test
npm run typecheck
npm run typecheck:e2e
```

### Local Nextcloud (recommended)

Start the persistent Nextcloud 34 preview with `NC_VERSION=34 RUN_BUILD=1 bash scripts/ci/start-preview.sh`; choose `NC_VERSION=33` for the retained NC33 preview; see [local preview](docs/LOCAL-PREVIEW.md) for credentials and lifecycle commands. Run `npm run test:local` or `make test` for the short daily check without Docker or browsers. `npm run test:light` explicitly starts the isolated NC33/NC34 CI checks. Use `npm run test:compatibility` for both installation paths and upgrades; `npm run test:full` only explicitly or before x.x.0. For a user-facing overview see [README.md](README.md); for implementation details and packaging see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Pull requests

- Keep changes focused and include a short test plan in the PR description.
- If behavior changes, add/adjust tests.
- Update `CHANGELOG.md` under `[Unreleased]` for user-visible changes.

## Browser acceptance and compatibility matrix

See [the NC33/NC34 acceptance matrix](docs/BROWSER-ACCEPTANCE.md) for the PHP/database combinations, Playwright profiles, root/subpath jobs, fixture setup and manual release checks. Run `npm run typecheck:e2e` and `npm run e2e:acceptance` against a disposable Nextcloud server.
