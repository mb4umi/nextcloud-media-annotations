# Full local NC33–NC35 validation — 2026-11-16

The matrix completed, but is not fully green. Backend and upgrade checks pass; the remaining browser failures require investigation.

Subsequent targeted work [resolved the Viewer startup failures in a patched NC35 Docker stack](NC35-WEBKIT-FIX-2026-11-16.md): all ten original identities passed, with 74 passes and four capability skips across the three affected partitions. That Viewer dependency correction is separate from the app runtime. The original matrix results below remain unmodified historical evidence for the unpatched server.

Tested source: `a4af240` plus the uncommitted bundle/package reductions and local test-runner changes. App version remains 0.9.4. This is local development evidence on a dirty tree, not clean-commit signing evidence or a published release. The default GitHub CI matrix remains NC33/NC34; NC35 was included explicitly through the local `NC_TEST_VERSIONS_FILE` override.

## Final coverage

| Nextcloud | PHP/database combinations passed | Browser tests passed | Browser failures | Expected skips |
|---|---:|---:|---:|---:|
| 33.0.9 | 12/12 | 256 | 0 | 4 |
| 34.0.4 | 12/12 | 256 | 0 | 4 |
| 35.0.2 | 9/9 | 246 | 10 | 4 |

Backend: **33/33 combinations, 2,211 tests, 13,266 assertions**, zero failures/errors/skips and no missing JUnit reports. NC33/NC34 cover PHP 8.2–8.5; NC35 covers PHP 8.3–8.5. Each PHP version was tested with SQLite, MariaDB and PostgreSQL. Actual runtimes: PHP 8.2.34/8.3.36/8.4.27/8.5.12; SQLite 3.40.1, MariaDB 10.11.19 and PostgreSQL 17.11.

Browsers: all **30 partitions** completed — five profiles (Chromium, Firefox, WebKit, mobile Chromium and mobile WebKit), root and `/nextcloud`, on all three majors. **758 passed, 10 failed, 12 expected capability skips**, across 780 logical test cases. The 12 permitted skips are image/video element-fullscreen on the emulated iPhone/WebKit profile. Every selected report contains 26 cases and no automatic retry. These profiles emulate devices and do not replace physical-device acceptance.

Local verification: production build, deterministic package equality/reproducibility, 138 frontend unit tests, both typechecks, zero-warning ESLint, Stylelint, nine tooling tests and PHP syntax for 57 files passed. The two corrected browser test files passed the E2E typecheck. The tested bundle SHA-256 is `6bb2565a7fd1154e7b19874fefc48b6b761c505a39294b41b6ba44a2de28538d`; Node 24.19.0 reports 137,883 gzip bytes, below the tightened 144 KiB budget.

## Upgrade preservation

All six paths passed:

- App 0.9.1 → 0.9.4 on NC33, NC34 and NC35.
- App 0.8.7 → 0.9.4 on NC33, exercising the legacy migration chain.
- Server NC33.0.9 → NC34.0.4 and NC34.0.4 → NC35.0.2 with the current app installed.

The checks verified root/reply IDs and contents, drawings, timestamps, review version, approval/editor, share overrides and old guest deletion receipts including reply cascade. Twelve before/after metadata captures had zero errors. Current app/server upgrades preserved schema/indices; the legacy migration added the expected five columns without removing columns.

## Remaining browser findings

- **nc35/root-mobile-webkit**: `acceptance/review-workflow.spec.ts:7` — compact admin controls select the uploader and stay in one row; `acceptance/review-workflow.spec.ts:145` — @smoke only authenticated team members can approve a version. [JSON report](../build/acceptance/full-2026-11-16/browser-nc35/root-mobile-webkit/playwright-report/results.json).
- **nc35/subpath-webkit**: `smoke/annotations-tab.spec.ts:7` — opens a media file and switches sidebar to Annotations; `smoke/annotations-tab.spec.ts:94` — saved image drawings reappear after reopening and selecting a comment; `smoke/annotations-tab.spec.ts:136` — accepted threads keep replies and deleted replies remain reachable; `smoke/annotations-tab.spec.ts:176` — internal video comments use the active playback timestamp. [JSON report](../build/acceptance/full-2026-11-16/browser-nc35/subpath-webkit/playwright-report/results.json).
- **nc35/subpath-mobile-webkit**: `acceptance/browser.spec.ts:83` — switching image/video files discards a late response from the previous file; `smoke/annotations-tab.spec.ts:7` — opens a media file and switches sidebar to Annotations; `smoke/annotations-tab.spec.ts:136` — accepted threads keep replies and deleted replies remain reachable; `smoke/toast-placement.spec.ts:50` — toasts float above accept/delete buttons. [JSON report](../build/acceptance/full-2026-11-16/browser-nc35/subpath-mobile-webkit/playwright-report/results.json).

The observed NC35 WebKit failures occur before the annotations flow: `/f/<id>` redirects to the correct Files route with `openfile=true`, the file and metadata requests succeed, but `#viewer` does not appear within the unchanged 20-second assertion. Files remains visible. No incorrect file ID, broken redirect or corresponding HTTP/annotations error was found. The cause remains open; the evidence does not distinguish a core Viewer/bootstrap problem, app interaction or test setup. Do not infer successful WebKit certification from passing backend or Chromium checks.

The subsequent [Viewer follow-up](NC35-VIEWER-FOLLOWUP-2026-11-16.md) records app-bootstrap regressions, live UI checks and a deterministic Core scheduling proof with an experimental patch. It does not supersede the ten failures or establish their cause.

## Harness correction and infrastructure history

The initial public-UI tests used global overlay selectors, which now match both the native file-row action and the Viewer action. Tests were corrected to target the actual Viewer or native Files action; assertions about visibility, badge count, placement and reopening were retained. Four complete NC33 root partitions were rechecked with this corrected harness. Product code and the tested bundle were unchanged.

The initial parallel execution put too much pressure on the 4.31 GiB Docker VM. The shared Linux Firefox service recorded two OOM kills, unexpected closed pages and high response latency. The extra browser matrix was paused, Firefox was recreated with 1 GiB shared memory, and the affected full partitions were checked serially without automatic retries or timeout increases. NC33 root-WebKit/root-mobile-Chromium/subpath-WebKit and NC35 root-Firefox passed 104/104 tests; NC34 root-Firefox passed another 26/26. Before those controls Docker usage was below 1 GiB, with no OOM/restart during them. Original failure reports were preserved rather than silently overwritten. These controls establish the final results under the repaired execution conditions; they do not prove the cause of every earlier timing failure.

A separate single NC33 subpath-WebKit toast diagnostic passed and is retained as diagnostic-only evidence. It is not added to the 780-case matrix total. Final report precedence is original reports, corrected-harness rechecks, then explicitly documented infrastructure controls, including failed controls if any.

## Evidence and cleanup

- [Combined machine-readable results](../build/acceptance/full-2026-11-16/matrix-results.json)
- [Backend totals and JUnit coverage](../build/acceptance/full-2026-11-16/backend-summary.json)
- [Upgrade schema/data verification](../build/acceptance/full-2026-11-16/upgrade-verification.json)
- [Initial browser findings and trace links](../build/acceptance/full-2026-11-16/browser-findings-initial.md)
- [Infrastructure-control verification](../build/acceptance/full-2026-11-16/browser-controlled-tooling/final-verification.json)
- [Runtime/source manifest](../build/acceptance/full-2026-11-16/manifest.json)

Reports, screenshots and traces remain under the ignored `build/acceptance/full-2026-11-16/` directory. Isolated local stacks were explicitly authorized by the user. Only matrix-owned containers/volumes were removed; persistent previews and their existing media/comments/settings were preserved. No source commit, push, release, signature or Store publication was performed.
