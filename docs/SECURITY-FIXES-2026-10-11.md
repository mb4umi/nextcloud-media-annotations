# Security fixes and GitHub run review — 2026-10-11

## Changes

1. Annotation JSON no longer exposes `shareToken`, including internal list and mutation responses. Public list/create/update responses expose only `belongsToCurrentShare`; guest edit/delete controls use that boolean and their existing receipt. Database token scoping and stored receipts remain unchanged. Clients must update alongside the backend because the response field was intentionally removed.
2. Public deletion checks the annotation's media version after authorization and returns HTTP 409 for archived reviews, for both receipt holders and public moderators.
3. Accept/reopen (including the legacy resolve route) use an atomic conditional database UPDATE restricted to active statuses. A deletion between the controller's read and the UPDATE cannot be undone. A deleted result yields HTTP 409 without publishing a success activity. Repeated transitions remain valid even on databases that report no changed rows for identical values.

The concurrency fix targets resurrection through moderation. It does not introduce general optimistic locking for edits or solve the separate first-status-insert race described in finding 4 of the audit.

## GitHub findings

Inspected the actual failed-job logs, not only the aggregate check:

| Run | Cause | Current status |
| --- | --- | --- |
| [38078692240](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38078692240) | NC33 Viewer intercepted pointer events on the approval confirmation; 25 browser tests passed, one failed. | `d43cf94` adds the NC33 `currentNode` fallback and a regression test. |
| [38077116597](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38077116597) | Same NC33 approval problem; NC34 folder-to-file flow exceeded its total 45-second budget. | Existing portal/node correction and bounded 90-second folder-flow budget. |
| [38074349350](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38074349350) | Backend tests passed, then host log copying failed with permission denied. NC33 saved-drawing reopening also failed. | Existing container-side log export and Viewer close/reopen lifecycle correction. |
| [38047895513](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38047895513) | Older broad browser matrix: multiple Viewer/sidebar timeouts, including mobile browsers and subpath operation. | Later fixes address these paths, but the current Light run alone does not certify the entire old browser matrix. |

The latest [master run 38089534770](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38089534770) and [branch run 38088199617](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38088199617) both succeeded on `d43cf94`. The master run includes runtime, NC33/34 backend, NC33/34 browser and aggregate Light; upgrade was skipped. These runs predate the new security changes in this working tree. The user subsequently requested commit, push and remote verification; the resulting runs are recorded below.

See also [the prior detailed analysis](GITHUB-TEST-FIXES-0.9.4.md). The full mobile/Firefox/WebKit matrix should be run before claiming those older failures are all verified resolved; do not infer that from green Chromium Light checks.

## CI coverage correction

The green Light browser jobs only selected eight `@smoke` tests. The two previously failing approval/folder acceptance tests were not included, so their absence cannot establish a fix. Both existing tests now carry `@smoke` as well as their inherited `@acceptance` tag. Light therefore checks ten Chromium cases per server, without broadening to the expensive cross-browser/subpath matrix. Assertions, pointer-based clicks and zero retries are retained.

## Regression coverage

- Real database tests cover serialized root/reply token removal, membership flags, deleted root/reply transitions and idempotent moderation.
- Controller tests cover archived receipt/moderator deletion, public root/reply response conversion, and conflict responses for accept/resolve/reopen.
- Existing frontend guest edit/delete/moderation tests now use token-free response fixtures.
- The provisioned-server API workflow additionally asserts that public and internal responses omit link tokens, public membership distinguishes internal/guest comments, and archived guest deletion preserves the comment.

## Local validation

- Node 24.19.0: 105 frontend tests passed; both typechecks, ESLint with zero allowed warnings and Stylelint passed. Production build passed.
- Five existing tooling tests passed; Playwright selection lists ten Chromium smoke cases after the two critical regressions were added.
- PHP syntax: all 46 files passed.
- Nextcloud 33.0.9 and 34.0.4, PHP 8.4.26, each on MariaDB and PostgreSQL: four successful backend runs, each with 32 tests / 202 assertions, no failures, errors or skips (128 test executions total).
- NC34 browser: ten Chromium smoke cases passed with zero skips, failures or flakes, including approval and folder navigation. The extended provisioned-server API workflow also passed.
- NC33 browser: ten Chromium smoke cases passed with zero skips, failures or flakes, including the previously failing pointer-based approval and folder flow. The extended provisioned-server API workflow passed.

Evidence: `build/acceptance/security-nc33/`, `security-nc34/`, `security-browser-nc33/`, `security-browser-nc34/`. Test services use disposable projects and databases. Remote CI verification follows the commit and push requested by the user.


## Final investigation

- The older run 38047227101 used a `Folder` mock where newer Nextcloud requires `IUserFolder`, and seeded an upgrade from a runtime missing the expected share-config API. Current conditional `IUserFolder` mocks and checked-in runtime fixtures replace these assumptions.
- Current NC33 app upgrade and the additional legacy migration chain both passed. Annotation data, share overrides and receipts survived; receipt deletion continued to work.
- Current NC33 full Chromium acceptance passed all 26 cases. Local Firefox startup failed independently of Nextcloud, with `sandbox_extension_issue_file_to_process` and a SWGL framebuffer mapping error. The local broad run was aborted and its disposable services removed. Linux GitHub runners will verify the full browser matrix.
- No meaningful regression test was removed or forced to pass. The existing element-fullscreen exclusion applies only when the mobile WebKit profile lacks that browser capability; real-device native video fullscreen remains a manual check.
- Production runtime verification passed, including reproducible archive generation.

## Remote Full verification

Security changes were committed and pushed as `4af8d38`. The explicit [Full run 38125873579](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38125873579) passed runtime, upgrade and both backend jobs. NC34 Chromium passed all 26 cases; Firefox exposed two test assumptions:

- The reply/status/deletion flow exhausted its total 45-second timeout after login and Files navigation consumed approximately 29 seconds. Its budget is now bounded at 90 seconds, and successful HTTP deletion is asserted before checking the deleted reply and archive view.
- The toast test measured the accept button before Playwright's click scrolled it. The trace places the click below that earlier rectangle. Both toast flows now capture the rectangle in the actual click event, as the application does, retaining the original horizontal and vertical placement assertions.

Neither test is excluded, retries remain disabled, and production code is unchanged by these two corrections. Full CI is rerun on the resulting commit.

The subsequent Full run is [38127207784](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38127207784), on `8eaa6af`. Further cross-browser investigation found:

- Linux WebKit reproducibly fails folder-to-file navigation even with the 90-second budget: Viewer covers the Annotations tab while the default Sharing tab is selected. Reconciliation required a mounted `.ma-sidebar`, creating a circular dependency. That requirement is removed; the actual open Files sidebar and node now trigger the official layout event before Annotations mounts. A focused unit regression covers the default tab.
- Mobile Files deliberately covers Viewer with its full-width details sidebar. The saved-drawing test now closes that sidebar before clicking Viewer's close button, then reopens the file and still checks persisted drawing selection and painted pixels.
- Approval checks use two actors and two complete page flows, so they receive the same bounded 90-second budget as other multi-page regressions. Anonymous navigation waits for DOM readiness and the actual approval UI, with a 30-second navigation cap.
- Full CI partitions browsers into ten independent jobs (five engines × two Nextcloud versions). Each still checks both webroots with fresh fixtures and no retries. Light and Compatibility keep their existing selections. The evidence gate requires every partition exactly once; additional tooling tests reject missing, duplicate, mixed, failed and stale partitions. Full still requires 20 browser/path/server combinations and all 24 backend combinations.

Linux diagnosis uses the matching Playwright container image and an isolated disposable NC33 server; Mac WebKit alone cannot certify the Linux behavior. No meaningful tests are excluded.

Additional local evidence:

- NC33 WebKit, mobile Chromium and mobile WebKit on both `/` and `/nextcloud`: 152 passing cases, four expected capability skips, zero failures or flakes, after fixing the mobile close sequence (`build/acceptance/final-mobile-nc33-fixed/`).
- The corrected Linux WebKit runtime passed folder navigation and 24 other cases. Its remaining local failure was `crypto.randomUUID` on the diagnostic HTTP container hostname (not a secure context). The diagnostic is repeated through loopback, matching GitHub's secure-context origin; that test is unchanged.
- 106 frontend tests, seven tooling tests, both typechecks, both linters and the production build passed with the layout and CI partition corrections.

The final GitHub Full run is dispatched after committing these corrections. Its result must establish the complete matrix; the local evidence above is not a substitute.

The loopback Linux run passed 25 cases, including public close/reopen and the corrected folder navigation. Its only failure was another stale geometry measurement: toolbar controls were read before a sidebar transition and their parent bounds after it. Both rectangles are now read in one browser evaluation, preserving the existing one-row and containment assertions. All five focused Linux checks (toolbar, folder, approval, reply/archive, toast) then passed without retries (`build/acceptance/linux-webkit-final-focused/`).

The complete [Full run 38128507775](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38128507775) on `bdb19d4` passed all 24 backend combinations (768 test executions, 4,848 assertions, no failures/errors/skips), all upgrades and seven of ten browser partitions on both paths. Its remaining three jobs exposed two test issues:

- Both desktop WebKit jobs exhausted the total 45-second budget during the second file's Viewer/sidebar opening in the deliberately delayed-response test. The traces show successful first-file interaction and close; this two-file regression now receives a bounded 90-second budget, with its stale-response assertions and request gate unchanged.
- NC34 mobile WebKit passed root but clicked the wrong recycled file row during automatic scrolling on `/nextcloud` in the export flow; the trace shows the Text editor firing instead of image Viewer. The helper now scrolls explicitly, re-resolves the named file button and verifies viewport presence before clicking. It retains real pointer interaction and Viewer assertions.

The resulting Linux NC34 mobile-WebKit suite under `/nextcloud` passed all 24 supported cases, with only the two expected fullscreen capability skips and zero retries (`build/acceptance/linux-mobile-webkit-final/`). Full CI is repeated on the final correction commit.

[Full run 38129852181](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38129852181) on `62dea0c` passed runtime, both backend matrices, upgrades and all six Chromium/Firefox partitions. The four WebKit jobs exposed two remaining helper assumptions:

- Worker authentication waited for the Dashboard's entire `load` event with a 12-second cap despite a successful redirect. It now waits for authenticated `domcontentloaded`, capped at 30 seconds. Smoke tests reuse the mandatory worker `authState` instead of navigating through login and Files a second time.
- A single scroll plus a viewport assertion is insufficient for Files' frame-scheduled row recycling and scroll-offset adjustments. The helper now waits two animation frames, re-resolves the named media button and polls its actual pointer hit target with a 15-second cap, scrolling again when necessary. The click remains real and every Viewer/business assertion is retained. Nextcloud's `VirtualList.vue` on `v34.0.4` confirms its recycled pool and `requestAnimationFrame` scroll updates.

All 26 Linux NC33 WebKit cases passed after this correction, with no skips, flakes or retries (`build/acceptance/linux-webkit-auth-scroll-final/`). The complete CI matrix is rerun on the resulting commit; successful older partitions are not substituted into its signing evidence.

The [Full run 38131173550](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38131173550) on `923d760` passed both backend matrices and upgrades. NC34 Firefox exposed a readiness assumption in two tests: the Viewer modal appeared before its lazy media slide, while overlay anchoring had only the default eight-second polling budget. The trace shows the correct image and the overlay moving into its active slide at the timeout boundary. The helper now waits explicitly for the visible active slide (30-second cap), then checks the same overlay-parent assertion with a 20-second cap. No rendering or business assertion is removed. All 26 Linux NC34 Firefox cases passed with this correction, without skips or retries (`build/acceptance/linux-firefox-viewer-ready-final/`). The complete remote matrix is repeated on the correction commit.

[Full run 38132415867](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38132415867) on `347704f` again passed runtime, upgrades and both backend matrices. Two additional setup/decoder assumptions surfaced:

- NC34 mobile WebKit failed worker login inside `click`, after the actual click had succeeded: its implicit navigation wait still used the 10-second default and full page load. Login now disables that implicit wait and retains the explicit authenticated `domcontentloaded` redirect check with its 30-second cap. Linux NC34 mobile WebKit passed 24 cases with only the two existing fullscreen capability skips (`build/acceptance/linux-mobile-webkit-login-final/`).
- NC34 Firefox passed the corrected Viewer anchoring cases but failed the additional `!video.seeking` predicate on the short video fixture. Annotation timestamps use `currentTime`, independently of decoder state. The test now asserts that the media clock is within 0.05 seconds of the requested one-second target, then retains the exact composer hint and successful POST/timestamp checks. This excludes a decoder-state prerequisite rather than the video regression. All 26 Linux NC34 Firefox cases passed (`build/acceptance/linux-firefox-clock-final/`).

The full remote matrix must pass on the resulting correction commit, with zero retries.

[Full run 38133693141](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38133693141) on `f3f775c` passed runtime, upgrades, both backend matrices and eight of ten browser partitions. Firefox on both versions and NC34 mobile WebKit verified the preceding corrections on both paths. Two remaining failures were in helper behavior:

- NC33 mobile WebKit under `/nextcloud` clicked a neighbouring Full-HD fixture instead of `Nextcloud.mp4`. The trace's input snapshot shows that `locator.click` performed another automatic scroll after the hit-target poll, recycling the row again. The helper now sends a real mouse click at the verified viewport point without a second scroll, and additionally requires the Viewer's heading to match the requested file. The entire Linux NC33 mobile-WebKit subpath suite passed: 24 cases and two existing fullscreen capability skips (`build/acceptance/linux-mobile-webkit-coordinates-final/`).
- NC34 desktop WebKit under `/nextcloud` reached the authenticated Dashboard URL but its scripts delayed `domcontentloaded` beyond 30 seconds. Worker authentication now waits for navigation commit and checks the protected OCS user endpoint using the browser session, asserting both success and the expected account ID. Dashboard rendering is not a prerequisite for captured authentication cookies; each Files test still waits for its actual UI. All 26 Linux NC34 WebKit subpath cases passed with the corrected session verification and pointer helper (`build/acceptance/linux-webkit-identity-final/`).

No browser profile or business test is excluded, retries remain zero, and the final Full matrix is repeated on this correction commit.

The [Full run 38135182259](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38135182259) on `3896ba6` passed runtime, upgrades, both backend matrices and eight browser partitions. NC34 mobile WebKit still missed Viewer after a moving Files row, and the added filename assertion caught Firefox opening the wrong file. Fixed viewport coordinates therefore do not remove Files' asynchronous list-layout race.

The final annotation setup uses Nextcloud's supported `/f/{id}` file link. The authenticated test actor's DAV metadata supplies the actual file ID; Nextcloud then loads the real Viewer and DAV Node through its normal route. Folder navigation, annotations controls, confirmation dialogs and other interactions continue using their existing real pointer/keyboard operations. General annotation tests no longer depend on targeting Nextcloud's recycled file rows.

Lifecycle coverage is preserved explicitly: saved drawings close Viewer and reopen through `OCA.Viewer.open({ path })` on the same page; the delayed-response regression switches files using Viewer's Previous button before releasing the old request, without reloading the page. It still asserts the pending first request, the video's timestamp UI and absence of the stale sentinel. All 24 supported Linux NC34 mobile-WebKit subpath cases passed (two existing fullscreen capability skips), and all 26 Linux NC33 desktop-WebKit root cases passed, without retries (`build/acceptance/linux-mobile-webkit-dav-final/`, `build/acceptance/linux-webkit-filelinks-final/`).

The complete GitHub Full matrix is repeated on the resulting commit.

[Full run 38137206225](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/38137206225) on `a20fdb1` verified runtime, upgrades and both backend matrices. Remaining browser failures exposed startup prerequisites rather than annotation failures:

- The two-actor approval test checked the public approval label after only eight seconds while the guest page was in the background. It now foregrounds each actor, waits explicitly for the public sidebar (30-second cap), then asserts the same approved label and absence of approval/status controls. Both actor tests passed under Linux NC34 Firefox without retries (`build/acceptance/linux-firefox-actors-final/`).
- NC34 WebKit displayed the Viewer shell before its filename heading. Both opening paths now retain the exact filename assertion with a 30-second startup cap, matching the existing active-slide readiness budget.
- NC34 mobile WebKit discarded an early programmatic seek and remained at zero. The internal timestamp regression now plays the real fixture, pauses when its clock reaches one second, verifies it remains below two seconds, and retains the exact `Comment at 0:01` label, successful POST and stored timestamp checks. Its bounded overall budget is 90 seconds. The affected video, approval and initial Viewer cases all passed under Linux NC34 mobile WebKit without retries (`build/acceptance/linux-webkit-readiness-final/`).

No functional case or browser is excluded. The complete Full matrix is repeated on this correction commit, and release evidence must come from that exact commit.
