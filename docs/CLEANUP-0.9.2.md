# Cleanup decisions for 0.9.2

| Item | Decision | Evidence/reason |
|---|---|---|
| `scripts/run-e2e.mjs` | Remove | No external repo references; duplicated reachability/runner logic, ignored CLI selection, silently skipped CI. `e2e` now uses the same runner as smoke/acceptance. Fixtures/setup belong to the isolated server helper. |
| `docker-compose.yml` | Merge | Old stack pinned 33.0.1 and duplicated services. Now a documented bind-mount override of the canonical CI stack. |
| `.github/workflows/e2e.yml` | Merge | Replaced by browser jobs in CI, consuming its verified runtime instead of rebuilding each combination. |
| CI `package-smoke` | Remove | `release:check` already packages, verifies contents and reproducibility. |
| Review API check per browser/path | Merge | Run once per NC major in the shared browser runner; browser/path UI tests remain. |
| Master PHPUnit | Keep, explicit only | Forward compatibility diagnostic moved to dispatch-only `edge.yml`; no support claim. |
| Demo/scan Playwright scripts | Keep | Public npm entrypoints still reference them; no evidence of obsolescence. |
| Vue, compiler, vue-loader, webpack preset | Keep | Nextcloud webpack preset configures Vue loader/compiler; removing renderer imports alone does not prove build dependencies obsolete. |
| CSS/style/TS/Sass loaders | Keep | Production Webpack pipeline still uses them. |
| Direct initial-state dependency | Remove | No source imports. Removed from the regenerated lockfile as well; no remaining SDK dependency requires it. |
| Playwright direct package | Keep | Demo scripts import it; acceptance imports `@playwright/test`. |
| Migration classes and regression tests | Keep | Needed for installed data and old upgrade chains. |
| 0.9.1 runtime fixture | Add, immutable | Frozen unpublished runtime for meaningful upgrades rather than relabelling the current implementation. Hash and provenance documented. |
| Historical maintenance record | Archive | Moved under `docs/history`; old vulnerabilities/test counts do not describe the current source. |
| NC33 implementation notes | Keep | Historical audit rationale and regression coverage; not the current support matrix. |
| Generated JS/packages/reports/cache | Ignore | Existing Git ignores already cover these; do not commit generated acceptance data. |
| Preview volumes and user's pending changes | Keep | Never cleanup targets. Only uniquely named test projects are removed. |

No broad dependency migration is needed to claim NC34 support. SDK compatibility is validated on both runtimes, not inferred from version numbers. Full matrices are explicitly opt-in.
