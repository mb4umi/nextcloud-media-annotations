# GitHub failure analysis for 0.9.4

Final NC33-specific cause, confirmed against the official server sidebar store: NC33 exposes `currentNode`, while the installed `@nextcloud/files` v4 proxy reads `node`. Thus the reconciliation guard silently skipped NC33 even when its observers ran. Use the underlying NC33 store's `currentNode` as a fallback to the SDK getter. The regression models the missing SDK value and asserts the official opening event receives the actual NC33 node. This addresses the remaining approval-dialog failure in [run 38078692240](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38078692240).

Source: [compatibility run 38074349350](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38074349350), commit `de6386d` (0.9.3). Downloaded both backend artifacts and the NC33 browser artifact, including its JSON report, screenshot and Playwright trace.

## Findings and corrections

- Both backend JUnit files contain 26 tests / 154 assertions with zero failures, errors or skips. The jobs failed afterward because the host runner could not read the container-owned Nextcloud log. Export the log inside the container's exit trap, including on PHPUnit failure; make only the exported diagnostic file readable. PHPUnit exit status remains authoritative.
- NC33 Chromium failed while opening the saved-drawing fixture a second time. The trace records two Files navigations taking about 15 seconds each; the test reached its 45-second total limit while checking the overlay. Close the actual Viewer, wait for its removal, and reopen the file without another page navigation. Allow a bounded 90-second budget for this creation/reopening flow; keep all drawing, selection and painted-pixel assertions and zero retries.
- Local verification additionally exposed premature MariaDB readiness: `mariadb-admin ping` can report success during initialization even when authentication fails. The isolated backend database healthcheck now requires an authenticated `SELECT 1` over TCP, so it waits for the final server rather than the temporary initialization socket.
- Runtime verification, NC34 browser acceptance and all upgrade checks succeeded in the original GitHub run. The aggregate Light check correctly rejected the failed child jobs.
- The first 0.9.4 rerun confirmed both backend fixes and upgrades on Linux, then exposed the same total-budget issue in NC34 folder navigation. Its trace spends about 20 seconds entering Files, then completes the folder overview and mounts the linked Viewer before reaching the 45-second cap at the final status assertion. Give this two-flow case the same bounded 90-second budget and wait for DOM readiness instead of unrelated page `load`; retain the file-link and status assertions. See [run 38077116597](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38077116597).
- That rerun's NC33 subpath trace also shows the Viewer intercepting the approval confirmation. The existing Files-content observer misses portal surfaces outside its subtree and layout changes made through attributes. Observe the actual Viewer/sidebar root attributes and their child changes, discover recreated roots through shallow body observation, and replay the official sidebar event only when the Viewer covers an open sidebar. A frontend regression covers late portal insertion, class-only changes and confirmation mounting. Pointer-based approval acceptance remains unchanged.

## Verification

Run frontend/static checks, reproducible packaging, both PHP 8.4/MariaDB backend suites and Chromium acceptance on NC33/NC34 at `/` and `/nextcloud`. Local evidence is under `build/acceptance/0.9.4/`; GitHub must repeat compatibility on the pushed 0.9.4 commit. Local macOS success does not certify Linux runner behavior.

Completed locally: 104 frontend tests, five tooling tests, both typechecks, ESLint without warnings, Stylelint and reproducible packaging; 52 backend tests / 308 assertions with exported mode-0644 logs; 104 Chromium checks with zero failures, flakes, retries or skips. Both server versions also passed the browser-independent review API checks. Upgrades were successful in the source GitHub run and will run again remotely for 0.9.4.

The NC33/NC34 compatibility gate remains required for 0.9.4 release preparation, since 0.9.3 did not produce a successful aggregate verification record.

After the portal-layout correction, all 104 Chromium checks passed again on both versions and both paths, with zero failures, flakes, retries or skips. These final runtime reports are under `build/acceptance/0.9.4/layout-nc33/` and `layout-nc34/`.
