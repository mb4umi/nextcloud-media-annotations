# 0.9.2 validation and timing evidence

## Reproduce

Use exact Node 24.19.0, Docker Desktop and fresh dependencies (`npm ci`).

- `npm run test:light`: standard verification for both NC33/NC34.
- `npm run test:compatibility`: one-time 0.9.2 certification, both Chromium paths and all three modern upgrades.
- `npm run test:full`: explicit only, or before x.x.0; not run for 0.9.2.

Authoritative local records are generated in `build/acceptance/light/all/evidence.json` and `build/acceptance/compatibility/all/evidence.json`, with backend JUnit/results, server versions, browser reports/screenshots and upgrade states below those directories. Each evidence record includes source fingerprint, commit, dirty state, package hashes and per-step durations. Never treat a failed preflight or a report with missing steps as certification. Local dirty-tree results do not permit signing; clean-commit GitHub evidence is required for final release preparation.

Compatibility covers Files/Viewer mounting, internal/public image/video comments, drawing persistence and reopen, guest receipts/password shares, review approval/version isolation, editor/folder behavior, 0.9.1 app upgrades on both server majors and NC33→NC34 server upgrade. The old 0.9.1 fixture is force-enabled on NC34 only to establish the unsupported previous-runtime baseline; current 0.9.2 must enable normally. Upgrades assert drawings/timestamps, thread replies, review version/approver/editor, share settings and guest deletion receipts.

## GitHub baseline — 10 October 2026

Read through authenticated GitHub API before implementation:

- Default branch `master`; repository private.
- Active workflows: `CI` and `NC33 browser acceptance`. The signing workflow file was not yet registered remotely.
- Latest completed CI: 3m33s, successful. Latest browser workflow: 43m15s, failed; these are wall times including queue/setup, not comparable successful test timings.
- Branch protection and rulesets return HTTP 403: GitHub Pro or a public repository is required for this feature on this repository. No live required-check settings were changed.
- Raw baseline data are under `build/acceptance/github-baseline/`.

The implementation replaces routine 12-backend/10-browser combinations with two backend and two browser combinations, reuses a verified package instead of rebuilding in browser jobs, removes the package-smoke rebuild and repeats the browser-independent API check once per server major. Full retains 24 backend and 20 browser combinations after adding NC34. Superseded CI is cancelled and PR branch pushes do not create a second workflow.

Measure local elapsed time from the generated evidence. A new hosted timing comparison needs a pushed clean commit and a CI run; local timing must not be presented as measured GitHub savings.

## Remaining release steps

Push a reviewed clean commit and run CI with Compatibility for 0.9.2. Supply that successful run ID to signing preparation. Publishing/signing was not requested for this implementation. Manual physical-device typing/fullscreen, released Safari/Edge, themes and screen-reader certification remain outside automated Chromium coverage.

## Compatibility result

The complete local Compatibility profile passed: 99 frontend tests, four tooling regression tests, 52 backend test executions (308 assertions), 100 Chromium checks across NC33/NC34 × root/subpath, and all three modern upgrades. No browser failures, skips or retries. Selected internal/public screenshots on both server majors were inspected for geometry and visible drawings.

After certification, historical documentation was clarified and two runner guards were tightened: a preview `NC_VERSION` cannot reduce a public profile to one major; browser jobs explicitly install the current stage without force and compare the installed app version. The final Light run covers those guards. Existing product code and compatibility behavior were not changed. The final Light tooling count is five.
