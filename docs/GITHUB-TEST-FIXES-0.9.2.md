# GitHub test failures reviewed for 0.9.2

## Sources

Authenticated GitHub inspection on 10 October 2026 covered:

- [Latest browser run on the current branch](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38047895513), commit `a25361c`: Chromium and Firefox passed both paths; desktop WebKit failed both paths, mobile WebKit failed both paths and mobile Chromium failed at the root path.
- [Last master release commit, labelled 0.8.7](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38042883746), commit `7158bd4`: browser failures included sidebar interception and mobile keyboard focus. The latest published tag returned by GitHub was `v0.8.6`; no GitHub Release entries were returned.
- [Earlier CI failure](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38047227101): the old-runtime upgrade seed returned HTTP 404 for share configuration; the optional master PHPUnit job rejected three `Folder` mocks because its return type changed to `IUserFolder`.

The registered workflows remain `CI` and `NC33 browser acceptance` until the local workflow changes are pushed. Rulesets and branch protection return HTTP 403 because this private repository's plan does not expose those features; no repository protection settings were changed.

## Failure-to-fix mapping

| Evidence | Correction | Verification |
| --- | --- | --- |
| Viewer intercepts clicks on sidebar tabs, drawing tools, replies, approval and close buttons | The existing 0.9.2 Viewer/Files reconciliation replays the official opening event after transitions finish, including when no new DOM mutation occurs. Inline confirmations are anchored to their sidebar. | Browser acceptance exercises the actual file entry point, pointer clicks, drawings, replies, close/reopen and approval; the animation completion regression also has a frontend test. |
| Anonymous mobile contexts did not reliably exercise the intended keyboard/focus surface | Preserve each project's viewport, touch and user agent; mount the drawer in the Viewer focus-trap subtree and preserve the focused field. | Existing public composer and delete-confirmation keyboard acceptance, run with the real mobile project settings. |
| Current WebKit reproduction times out entering Files during the two-actor export test, despite a rendered Files page | Close the worker's temporary login context after obtaining storage state; activate the actor page before navigating so WebKit does not leave it throttled in the background; retain `DOMContentLoaded` and visible-row readiness. Navigation and row readiness have bounded 30-second limits independent of the 15-second action limit. The two-actor, two-download test has a bounded 90-second budget. | Run the export acceptance in the failed browser profiles with zero retries. |
| Desktop-only opacity assertions conflict with intentional touch accessibility | Assert hidden edit/delete actions before hover on hover-capable devices; assert visible, usable actions on touch devices. No test is skipped. | The same guest-edit/export test runs for desktop and mobile. |
| WebKit file-switch regression opens the next file while the old Viewer is still being disposed | Wait for the previous Viewer to leave the DOM before opening the next file, rather than treating its closing animation as completed. | Run the file-switch acceptance with two workers and zero retries. |
| Master `getUserFolder()` return contract rejects `Folder` | Use `IUserFolder` mocks when the interface exists; retain `Folder` on supported older servers. Production support stays NC33/NC34. | All backend tests on both supported servers; isolated PHPUnit contract check using the actual official master `IUserFolder` and `IRootFolder` interfaces. This is not certification of the complete master server. |
| Upgrade seed uses a newly installed runtime before Apache refreshes its routes | Current setup refreshes Apache before seeding; upgrade runner refreshes it again after replacement. | Existing 0.9.2 upgrade certification; the historical failing run predates that fix. |
| Failures repeated three times and duplicate browser workflow rebuilt identical runtimes | Existing 0.9.2 CI defaults to Light, builds once, shares artifacts and makes retries diagnostic only; Full is explicit. Master is dispatch-only and preserves its PHPUnit XML. | Local tooling tests cover profile and evidence gates. New GitHub execution still requires pushing the changes. |

## Local evidence

Reports are generated under `build/acceptance/github-regression/`: backend JUnit/results, browser HTML/JSON/traces per server/path/project and a final summary. The targeted browser run uses the three previously failing profiles at both paths on both supported server versions, with two workers and zero retries. It is a targeted browser regression, not a Full certification. Only the two documented native-fullscreen checks per mobile WebKit path may be skipped when the engine lacks the element-fullscreen API; real-device video fullscreen remains manual.

Linux GitHub runner behavior is only confirmed by a new remote run after these local changes are pushed. Local Playwright runs use the macOS browser builds. Do not reuse older certification as evidence for a changed source fingerprint.

Completed local regression: 304 browser checks passed across the twelve server/path/profile combinations, with zero failures, flakes or retries. Eight mobile WebKit fullscreen cases carry the explicit API limitation above. After the final actor-activation change, both NC33 WebKit paths and all six NC34 combinations were rechecked; NC33 mobile results precede that last helper change. Backend checks passed 26 tests / 154 assertions on each supported server (PHP 8.4 / MariaDB), plus the isolated master contract check (one test / two assertions). E2E typechecking and all five tooling tests passed.

The successful browser reports total approximately 16 minutes of test execution, excluding provisioning and failed diagnostic attempts. This is a narrower profile than the historical 43-minute GitHub run and uses another operating system, so the figures do not establish a comparable CI speedup. The machine-readable summary records each duration, runtime hash, commit, dirty state and scope limitation in `build/acceptance/github-regression/results.json`.
