# Media Annotations review audit and design

**Decision recorded 2026-12-12 12:22:54 +01:00** · Unreleased 0.9.13 · Base `918b3e4fc334c88d5f1ab87799410d0fde34705c` plus local changes.

A reviewer needs to know **which file revision they are seeing, who left the feedback, and whether their work was saved**. Those three questions determine the architecture. A comment belongs to one revision, its author has a known source, and the result of a write remains distinct from the health of the next read.

This audit traces the Files sidebar, public drawer, revision and status reads, comment writes, guest receipts, drawing serialization and notification delivery. It samples folder summaries, mail and Viewer integration. The README and acceptance scenarios supply the product requirements. The earlier local reviews were leads to check against the current source. For example, the baseline already excludes deleted public feedback and explicitly selects public fields. The code provides no basis for attributing intent.

## Findings and changes

| Priority | Observed behavior in the baseline | Decision and implementation time (+01:00) |
| --- | --- | --- |
| High | Two independent reads could return status for one revision and threads for another. Changing the version selector left old actions on screen and checked only the filter when a read completed. Public replacement detection ran only on a timer. | 2026-12-12 12:22:17. [Review session](../src/sidebar/reviewSession.ts) validates revisions and discards superseded responses. The panel withdraws old actions on revision selection. A replaced public file ends the session with a persistent reopen notice. |
| High | A successful comment write could be reported as failed when reloading the list failed. Save completion cleared text typed during the request. Changing filters recreated enabled submit buttons mid-request. | 2026-12-12 12:22:17. [Composer](../src/sidebar/mountSidebar.ts) and [thread forms](../src/sidebar/sidebarView.ts) preserve changed drafts, separate save and reload outcomes, and track pending thread writes across redraws. Retry reads the review only. |
| High | A public comment was inserted before a second query attached its receipt hash. Recipient lookup could throw outside the delivery handler after persistence. | 2026-12-12 12:15:21. [Guest creation](../lib/Controller/PublicAnnotationApiController.php) passes the hash to the initial insert. [Notification delivery](../lib/Service/MediaAnnotationsNotificationService.php) handles recipient and dispatch failures together. The client sends the deletion receipt in a header. |
| High | Signed-in creates accepted a supplied display name. Guest and account authors rendered identically. A first-time guest reply looked for the current name inside the wrong DOM subtree. | 2026-12-12 12:15–12:16. The account supplies the signed-in name. Public records expose an `isGuest` flag. Both forms use the live guest field. Roots and replies display a localized guest label. Existing names remain as stored. |
| High | Approval and assignment could both see a missing status row and try to insert it. The unique constraint allows one winner. | 2026-12-12 12:19:21. [Status writes](../lib/Service/MediaStatusService.php) reload the row on a unique conflict and apply only the requested change once. Other database errors propagate. Same-field writes still use last-writer-wins. |
| Medium | A successful retry after initial failure skipped polling. An updated poll reloaded the full review a second time and could redraw over newly active input. | 2026-12-12 12:22:17. Start one poller on first success. Check activity on both sides of the read and render that result directly. Review GET requests time out after 30 seconds. Clearing the Files node disposes the session. |
| Medium | Long freehand strokes could exceed the 20,000-byte server limit. Moving playback before submission could make a comment seek to a different frame than its drawing. | 2026-12-12 12:17:04. [Serialization](../src/overlays/overlayData.ts) leaves small drawings intact. Oversized strokes retain endpoints and sample turns, with at most 750 normalized points rounded to five decimal places. Fine detail can change. Submission uses the drawing frame. |

## Greenfield architecture

Use one Nextcloud app and its existing identity, storage and permission model. The useful unit of isolation is an open review of a revision. A separate network service would introduce another identity and file-version synchronization problem. Retain the current storage schema while moving decisions to modules that can enforce them once.

| Module | Interface and responsibility | State |
| --- | --- | --- |
| Review session | `refresh({version?, mode?, preserveScroll?})`, closed by the mount's abort signal. Own the pinned revision, requested selection, generation, per-revision thread drafts and polling lifecycle. A superseded response cannot publish. | Implemented for both entry points. |
| Viewer adapter | Supply the active file, playback clock, frame geometry and media lifecycle. Keep all host DOM selectors here. | Partial. Viewer discovery and timers remain in multiple files. |
| Review reader | Resolve access and media revision once. Return threads, status and available actions in one response. Keep guest and signed-in projections separate. Fetch editor candidates on demand. | Public reads already include review status. Signed-in reads still use two requests. The session checks their revision metadata. |
| Review commands | Bind changes to the displayed revision. Validate author and permission on the server. Store comment and receipt hash together. Acknowledge persistence independently of optional effects. | Implemented for the changes above. Durable request deduplication remains open. |
| Delivery | Persist pending work, claim a batch in a short transaction, deliver outside the lock and record completion or retry. | Immediate notifications are best effort. Digest delivery still holds a lock during SMTP. |

### Why this interface

1. **Small session interface.** One read method and an abort signal put retries, polling and selection in one place. Tests can control the transport and observe the resulting view.
2. **Event reducer.** Typed actions and an effect executor would make replay and offline editing easier. Every form would have to translate events and results into a second model. There is no current offline queue.
3. **One method per command.** Calls such as `approve()` and `postReply()` read well. Coupling every command to the session would also pull guest storage, confirmation dialogs and playback into its interface.

Choose the first design. Keep the command controls attached to the committed snapshot. The [header](../src/sidebar/reviewHeader.ts) binds revision selection, status, editor and export, while the session owns ordering. The transport seam allows a future combined read without changing the controls. Keep the existing public and internal routes available during that transition.

## Remaining work in priority order

1. **Verify the two operational blockers independently.** The NC34 preview has a retained Nextcloud volume and an anonymous MariaDB mount missing a core table. Identify the matching database from backups or volume history before changing either. Plan an explicit migration to a named preview database volume with row-count and file-ID checks. Changing the mount blindly can hide existing data. The [reported upgrade loop](ROADMAP.md) remains unresolved. A bounded GET and working retry improve recovery without establishing its cause.
2. **Close the uncertain-write gap.** If the server commits and the network loses the response, the browser may never receive the guest receipt. Add a client-generated operation ID scoped to actor or guest session, file and revision. Define authenticated recovery of the original result, retention and payload mismatch behavior. Test a dropped response, a duplicate submit and a conflicting payload before enabling write retries.
3. **Make thread changes atomic.** `AnnotationService::create` checks the parent before insert. A concurrent root deletion can interleave with a reply. Serialize both operations on the same thread, then test both orderings on supported database engines. Verify first-write status conflicts with two real connections as well.
4. **Reduce read costs.** `StatusApiController::get` enumerates editor candidates on each writable review poll. `overview` groups comment counts but reads status per file. Load candidates on opening the selector, batch statuses by file and revision, and measure query counts with 1 and 100 files. A future validator for unchanged reviews must include visibility, permissions, deletions and status changes.
5. **Isolate delivery and interaction risks.** Move SMTP out of `CommentMailStateMapper::withState` using leased batches and test interrupted delivery. Replace the seekable card's button role around other controls with a native seek action while preserving pointer selection. Check focus order, touch targets and narrow-screen guest labels in a working Viewer.

## Verification record

All results below refer to **Media Annotations 0.9.13, unreleased, base `918b3e4fc334c88d5f1ab87799410d0fde34705c` with local changes**. The first run used the baseline implementation and local regression tests. Times are Europe/Berlin.

| Time | Run and result |
| --- | --- |
| 2026-12-12 12:12:53 +01:00 | Before implementation, the sidebar run had 29 passes and seven failures. One failure was a timeout after an earlier test left a pending mock. It is not independent proof of a product timeout. |
| 2026-12-12 12:14:18 +01:00 | First session implementation passed all 36 sidebar tests and the application type check. |
| 2026-12-12 12:16 +01:00 | First local profile passed 151 frontend tests and both type checks, then stopped at ESLint. Fixed the parameter documentation and property layout. |
| 2026-12-12 12:17–12:20 +01:00 | The prescribed NC34 preview script timed out at readiness with HTTP 500. Nextcloud 34.0.4, PHP 8.5.11, MariaDB reported missing `nextcloud.oc_appconfig`. No app deployment, database repair, restoration or volume deletion. Both started containers were stopped at 12:21 +01:00. |
| 2026-12-12 12:22:33 +01:00 | Final `npm run test:local` passed on Node 24.19.0. Vitest 4.1.12 passed 155 tests across 25 files. Both type checks, ESLint, Stylelint, 14 tooling tests and syntax checks on 72 tracked PHP files passed. |
| 2026-12-12 12:22:37 +01:00 | Production webpack 5.106.1 build passed. |
| 2026-12-12 12:22:47 +01:00 | Measured 443,431 raw bytes and 139,253 gzip bytes. English and German JS catalogs matched their JSON equivalents. The two new PHP tests passed explicit syntax checks. PHPUnit 11.5.57 passed 23 tests and 174 assertions in memory using local PHP 8.6.0 and copied NC34.0.4 interfaces. The five test classes cover both annotation controllers, annotation persistence through a mock mapper, notifications and status writes. No Nextcloud server bootstrap, database connection or preview PHPUnit run. |

Local PHP 8.6 is outside the declared runtime range. These checks do not certify supported PHP/database combinations, actual database concurrency, browser layout, reverse-proxy receipt forwarding or an upgrade. No full matrix or compatibility change.
