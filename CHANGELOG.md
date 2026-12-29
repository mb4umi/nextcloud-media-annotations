# 0.9.15 — 2026-12-29T13:02:24+01:00

- Keep confirmation buttons inside narrow sidebars, including long translated labels.
- Show approved versions in green, reviewed versions without approval in blue, versions in review in red and old versions in grey.
- Update the app icon and add concise feature lists in English and German.

# 0.9.14 — release candidate prepared 2026-12-28T17:46:06+01:00

- Import timestamped feedback, keep reviews tied to file revisions and protect guest feedback on shared links.
- Improve sidebar controls and playback when opening comments from Files.
- Exclude the unused Node Buffer shim from browser builds and align app metadata with the App Store schema.

- 2026-12-28T19:32:42+01:00 — Wait for a status update to finish before accepting another approval. Show the saved status on the review indicator.

## Development notes

- 2026-12-28T13:15:04+01:00 — Upgrade axios to 1.23.0, parse5 to 8.1.1 and postcss-selector-parser 7 to 7.2.1. Override domutils for htmlparser2 8 in the Stylelint toolchain with 4.1.2. [Verification](docs/dependency-maintenance-2026-12-28.md)

- 2026-12-23 23:17:33 +01:00 — [Import verification](docs/COMMENT-IMPORT-VALIDATION.md) passed for 0.9.13 at `130c88c` with local changes on Nextcloud 33.0.9, 34.0.4 and 35.0.2. Desktop and mobile Chromium, batch API, local checks and targeted PHP mocks passed.
- 2026-12-23 23:04–23:15 +01:00 — Import timestamped video comments through the download menu or the authenticated batch API. Preview TXT, SRT, WebVTT, CSV and JSON, skip duplicates and undo the imported set. Preserve milliseconds in CSV and group activity and notifications per import.

## Dependency security maintenance — 2026-12-21T18:44:36+01:00

- Application version 0.9.13; lockfile-only maintenance.
- Update vulnerable Semver 6.3.1 to 6.3.2 and compatible Semver 7 consumers. Keep the existing app compatibility range.
- Tested version, base commit and check timestamps: `docs/dependency-maintenance-2026-12-21.md`.

- 2026-12-12 12:56:32 +01:00 — Verified 0.9.13 at `4c02e61` with local sidebar, Files and player changes. The production build and `npm run test:local` passed (160 unit tests, 14 tooling checks, type checks, lint and 74 PHP syntax checks). On Nextcloud 33.0.9, a Files comment opened the video paused at 2.344 seconds and focusing the composer cleared the center play control.
- 2026-12-12 12:55:53 +01:00 — Open media from the Files sidebar, hold timed comments at their saved frame and pause playback while entering a comment. Hide the center play control while the field has focus.
- 2026-12-12 12:49–12:54 +01:00 — Move the annotations button to the top right of the media. Use a comment icon, count and status dot in Files. Keep author names readable in narrow panels, put edit and delete last, restore full contrast for completed comments and place the submit button inside the field.
- 2026-12-12 12:22:17 +01:00 — Keep review actions on the displayed revision, resume automatic updates after retry and preserve newer drafts when saves complete. Distinguish a saved comment from a failed reload.
- 2026-12-12 12:19:21 +01:00 — Preserve independent approval and editor changes when both create the first status for a revision.
- 2026-12-12 12:17:04 +01:00 — Fit long freehand strokes within the upload limit and keep video comments on their drawing's frame.
- 2026-12-12 12:15–12:16 +01:00 — Label guest feedback, use account names for signed-in comments and let guests reply before posting a top-level comment. Save guest receipt hashes with comments, send deletion receipts in a header and keep notification failures from invalidating saved changes.

- Exclude deleted comments and replies from public links and remove the Deleted filter from the guest panel. Limit public annotation responses to fields used in public reviews.
- Put the current playback time inside the video comment field, remove the character-limit helper text, and add a compact Enter icon to post comments.
- Scroll review controls with the comment list and bring back the comment filters when scrolling up.
- Hide the preview while reading annotations. In narrow sidebars, bring it back while creating or viewing a drawing.

## Security maintenance — 2026-12-07 13:16:09 +0100

- Verification details, tested version and timestamps: `docs/dependency-maintenance-2026-12-07.md`.
- Version 0.9.13; dependency maintenance on the existing default branch.
- Cache follow-up at 2026-12-07T13:23:23+01:00: require API-compatible flat-cache 4.0.1 and verify cold/warm lint cache persistence to remove the vulnerable Glob chain.
- Update DOMPurify, minimatch, http-proxy-middleware and compatible build-tool dependencies; require patched WebSocket Driver. Keep the existing app compatibility range.

# 0.9.13 — 2026-11-20

- Fix comment digest state updates on SQLite, reserving its write transaction before reading instead of issuing unsupported `FOR UPDATE`; retain row locking on MySQL/PostgreSQL and cover locking, rollback and recipient transfers with integration tests.
- Add asynchronous comment email digests for first-time commenters and accounts returning after 24 hours, with configurable owner/reviewer delivery, cooldown batching, native mail preferences and templates, and up to three delivery attempts. Keep comment Activity entries without duplicate Activity emails.
- Guard PHPUnit against destructive cleanup on persistent previews and document the isolated NC33–NC35 backend checks, SQLite/MySQL/PostgreSQL validation and fresh NC34 live digest checks.
- Include opt-in NC35 Viewer startup diagnostics and the separately verified dependency correction; the app package does not modify Nextcloud's bundled Viewer.

# 0.9.12 — 2026-11-16

- Check Nextcloud 35's PHP, command, database and removed-API requirements; retain PHP 8.2 compatibility for NC33/NC34 and document NC35's PHP 8.3 minimum. No additional mandatory app API adaptation was needed.
- Record the full NC33–NC35 backend/browser/upgrade matrix, including ten unresolved NC35 WebKit Viewer-opening failures. Add real-SDK bootstrap regression coverage and failure-only Viewer diagnostics without retries or alternate opening paths.
- Reduce production JavaScript by omitting inline CSS source maps, the unused Node stream adapter and obsolete status-card styles. Keep developer docs and Sass sources in the source repository, preserve runtime license notices and README source links, and enforce tighter 480 KiB raw/144 KiB gzip bundle budgets.
- Declare support for Nextcloud 35, retaining Nextcloud 33/34 and their existing PHP requirements. NC35 verification uses its persistent preview; the automated CI matrix remains NC33/NC34.
- Security dependency maintenance (2026-11-13): update vulnerable npm dependencies and pin patched transitive minimatch, XML parser, qs and UUID versions through scoped overrides.
- Raise the raw bundle budget from 512 to 528 KiB for the measured 517 KiB bundle after the patched glob matcher update; retain the 160 KiB gzip release limit.
- Elliptic remains an upstream low-severity tooling dependency without a patched release.

- Preserve unsent replies and inline edits across filters and refreshes within the open review session, scoped to the file revision.
- Remove collapsed replies from keyboard navigation, restore focus after editing, and support arrow-key navigation in the annotation filters.
- Prevent IME character confirmation from submitting comments; validate the 5,000-character Unicode limit consistently with actionable inline errors.
- Keep the comment action reachable at 320 px, improve active-filter contrast, and use file-version wording for image and video approvals.
- Announce review feedback through persistent live regions and keep errors visible until dismissed.
- Render Files row review statuses as dots using the existing status colors; keep status names in tooltips and accessible labels.
- Show current-version comment totals and review status in internal Files rows, with photo thumbs-up counts. Share one summary request across the folder and refresh after review edits.
- Add a quick 👍🏻 annotation action for images and timestamped video feedback, preserving unfinished comment drafts.
- Place the public overview's annotation button and count in Nextcloud's native file-actions column. Keep a corner fallback for views without inline actions and preserve the separate Viewer button.
- Highlight a missing guest name with a theme-aware red border, focus outline and readable validation hint; clear the error when a valid name is entered.
- Refresh the local preview's asset-cache key when deploying a new build at the same app version, so browser reloads use the updated UI.
- Move admin options into their own “Media Annotations” section and enable annotations on public share links by default when no global value is saved. Explicitly disabled settings and per-share overrides remain effective.
- Persist admin checkbox changes through an explicit settings handler, avoiding NC33's integer-to-string storage error and keeping saved choices consistent with the API.
- Report and clean up annotations whose media file no longer exists: `occ mediaannotations:cleanup-orphaned-annotations` (with `--dry-run`) plus a repair step that runs on upgrade and `occ maintenance:repair`. Annotations are keyed by file id, so a data volume restored without the database leaves every comment pointing at a file that is gone; the command soft-deletes them and drops the matching media statuses.
- Verify authenticated test actors through the session API and use native Nextcloud file links for media setup; wait for the active Viewer slide and annotation overlay across browsers.
- Keep the stale-response file-switch regression inside the same Viewer session; verify video timestamps against actual playback with a bounded 90-second test budget.
- Activate the guest page and wait for public approval details before returning to the owner in the two-actor review regression.
- Keep the default Files sidebar tab reachable while Viewer opens a linked review file, including Linux WebKit.
- Close the mobile details sidebar before closing Viewer in the saved-drawing regression; bound the two-actor approval flow at 90 seconds.
- Run Full CI browser engines in independent jobs and require every engine on both servers at the completion/signing gate.
- Measure toolbar controls and their parent bounds in the same frame during sidebar transitions.
- Re-resolve Files' virtual rows after scrolling before opening media; bound the two-file stale-response regression at 90 seconds.
- Wait for authenticated DOM readiness and frame-scheduled Files row recycling; reuse fixture authentication in smoke flows.
- Measure toast anchors at actual click dispatch after browser scrolling; give the multi-step reply/archive regression a bounded 90-second CI budget and assert its deletion response.
- Include folder-to-file navigation and pointer-based approval regression tests in the Light CI smoke selection.
- Remove public share bearer tokens from annotation responses; expose only current-share membership for guest actions.
- Reject public deletion of comments on archived media versions, including receipt-based and moderator deletions.
- Apply accept/reopen transitions atomically so concurrent deletion cannot resurrect a comment; report conflicts as HTTP 409.

# 0.9.4 — 2026-10-10

- Read NC33's `currentNode` when the SDK's NC34 `node` property is unavailable, allowing Viewer/sidebar reconciliation to keep approval dialogs reachable.
- Export private Nextcloud logs inside backend test containers so Linux runner permissions do not turn passing PHPUnit suites into failed jobs.
- Wait for authenticated MariaDB queries before starting isolated backend tests.
- Exercise saved-drawing reopening through the actual Viewer close/open lifecycle with a bounded budget for the two-step flow.
- Observe Viewer/sidebar portal layout changes so the Viewer cannot cover approval confirmations; bound the folder-to-file acceptance flow for cold CI runners.

# 0.9.3 — 2026-10-10

- Hide public export controls, fit Full-HD media beside the public comment drawer, expose overview comment counts and show guest-name validation beside the name field.
- Simplify timestamp cards, reveal edit/delete actions on hover or keyboard focus, and add compact export/editor menus with a colored review-status indicator.
- Support Nextcloud 33 and 34 with separate persistent previews and pinned test runtimes.
- Default local and GitHub checks to Light; run Full only explicitly or before x.x.0.
- Reuse one verified runtime across CI jobs; remove duplicate packaging and browser-independent checks.
- Add compatibility/upgrade profiles, timing evidence and commit-bound signing gates.
- Address reported GitHub test failures with completed Viewer-close synchronization, released login contexts, touch-aware action checks and compatible master user-folder mocks.

# 0.9.1 — 2026-10-10

- Compact the review controls into one row: review status, responsible editor, export; remove the version text.
- Offer CSV and one-second SRT exports for all or only open comments.
- Select editors with write access from a dropdown, defaulting to the file owner when no editor is assigned.
- Reveal comment editing on hover or keyboard focus; keep it accessible on touch devices.

# 0.9.0 — 2026-10-10

- Distinguish completed comments from explicit, version-specific video approval with approver and time.
- Bind reviews to server ETags; retain earlier comments/statuses as internal read-only review archives and preserve existing data on upgrade.
- Assign a responsible editor with permission-checked notification delivery and owner fallback.
- Refresh visible reviews automatically while preserving active inputs, drafts and dialogs.
- Add a compact CSV feedback export, own-comment/reply editing (including guest receipts), and a project-folder review overview.
- Include the current sidebar UI refinements in this release.
- Pin Node 24.19.0; use one local/CI release verification command and deterministic ZIP/tar packaging.
- Replace duplicate parameter-documentation warnings and generic bundle warnings with documented lint rules and enforced raw/gzip size budgets.
- Unify release documentation and add explicit signed-artifact preparation without automatic publication.

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Current version: **0.9.12** (kept in sync with `appinfo/info.xml`, `package.json`, and `package-lock.json`).

## [Unreleased]

## [0.8.7] - 2026-10-10

### Changed

- Add an isolated local PHP/database matrix runner and a persistent Nextcloud 33 demo server; require actual JUnit evidence and align the official test bootstrap configuration with installation.
- Require Nextcloud 33 (maximum 33); use Node.js 24 and the typed Files sidebar/DAV Node API. Remove registration for older servers and the unused Vue renderer.
- Split the imperative sidebar into session, rendering, loading, media control, and shared feedback. Dispose drawings, dialogs, subscriptions and pending work when changing files or closing a view.
- Add German and English translations, correct project links, and share a runtime packaging allowlist including licenses.
- CI tests Nextcloud 33 with PHP 8.2–8.5 across three databases; unavailable smoke instances fail in CI.

### Added

- Nextcloud 33 CI matrix for PHP 8.2–8.5 with SQLite, MariaDB and PostgreSQL.
- Playwright acceptance for Chromium, Firefox, WebKit and two mobile profiles, at server root and under `/nextcloud`, with reports, screenshots and traces.
- Keyboard/dialog, fullscreen, failed/delayed request, file-switch and public deletion-policy cases.
- Separate TypeScript checking for browser fixtures and tests.

### Fixed

- Keep public image drawings on the active Viewer media instead of an early overview/avatar anchor; restore the public sidebar after closing and reopening the file without reloading the page. Keep the mobile Viewer close control reachable and show an unobstructed image preview in the guest drawer. Add anonymous Playwright regressions for all drawing tools, actual visibility and repeated reopen cycles.
- Keep public inputs visible and inside the Viewer focus scope, preserve complete editable guest names, and let Enter reach the composer before shielding Viewer shortcuts.
- Show accepted thread replies and deleted replies with their parent context; align own-receipt and public moderation actions with backend permissions.
- Display saved image drawings when selecting their comments.
- Show retryable load failures, propagate errors, retain refresh requests arriving during an active fetch, and ignore stale sessions.
- Preserve installation subpaths and encoded file names when resolving DAV Nodes.
- Reject deleted or nested reply parents; include the Unix-second boundary in delta queries; delete threads and revoke receipts atomically.
- Support password-protected public links after core authentication, reject sessions after password changes, and let owners configure protected links without a guest session.
- Ignore preloaded neighbouring Viewer media when drawing or synchronizing video timestamps.
- Run anonymous browser tests without login cookies and verify actual NC33 Viewer/sidebar integration.
- Accessible composer names and delete-dialog focus navigation inside the Viewer.
- Scroll narrow/short Files sidebars without collapsing the comment list or shifting composer controls as comments load; keep public filters clear of the close button.
- Keep the annotation button away from preloaded neighbouring slides and Viewer controls; display mobile drawings on the Files preview.
- Follow late/replaced video players and clear stale actions immediately on filter changes.
- Preserve active drafts by letting the official Files tab own its lifecycle; prevent Viewer focus theft during sidebar opening.
- Reconcile missed Viewer/sidebar opening events after transitions and preserve the overlay button through metadata/anchor updates.
- Preserve existing build reports when packaging.

### Validation

- See [NC33 implementation and validation](docs/NC33-IMPLEMENTATION.md) for the audit findings, regression coverage, and release gates.

## [0.8.6] - 2026-04-21

### Changed

- Release `0.8.6`: version aligned in `appinfo/info.xml`, `package.json`, and `package-lock.json`.

### Fixed

- Image drawing on Nextcloud 33: the Files Viewer’s image zoom/pan layer was capturing pointer and wheel events before they reached our draw surface. The drawing session now mounts a fixed, top-layer hit target on `document.body`, sets `touch-action: none`, blocks `wheel` (capture, non-passive) during the session, and uses non-passive pointer listeners with `preventDefault`/`stopPropagation` so point/rectangle/freehand tools work on photos again.
- `src/overlays/overlayViewerDom.ts`: when `img.viewer__content` is missing, pick the largest visible `<img>` inside `.viewer__file--active` (instead of failing or matching tiny chrome icons) so media rects match the real preview.
- `src/overlays/viewerCanvasOverlay.ts`: position the non-interactive annotation preview canvas using `getViewerMediaRect()` and raise its z-index so it stays aligned with the visible image in NC 33.

### Added

- `scripts/deploy/minimal-deploy.sh`: run `rm nextcloud-media-annotations.zip` on the SFTP server before `put` so each deploy overwrites the previous upload (servers that do not support `rm -f`).


## [0.8.5] - 2026-04-16

### Added
- App-Store metadata: add `website`, `repository`, `screenshot`, and `notifications` provider declarations in `appinfo/info.xml`.
- Packaging hardening: remove the legacy `appinfo/app.php` global bootstrap (scripts/styles are now injected only in Files + public share contexts via listeners).
- Compatibility: raise PHP minimum version to 8.2 for the Nextcloud 33 track (kept in sync across `appinfo/info.xml` and `composer.json`).
- Repo hygiene: add `SECURITY.md`, `CONTRIBUTING.md`, and `CODE_OF_CONDUCT.md`.
- **Nextcloud 33 support**: the Annotations sidebar tab and overlay button now work on Nextcloud 33 alongside continued NC 31/32 support. Runtime detection (`window.OCA.Files._sidebar`) picks the active sidebar API so only one tab is ever rendered.

### Fixed
- Public-share security: reject password-protected and expired shares in token resolution; apply both anonymous and user rate limits to public annotation endpoints.
- Public-share UX correctness: validate `parentId` at the controller boundary; increase delete-receipt entropy.
- Safety: scope the “open details sidebar” DOM-click fallback to sidebar containers to avoid misclicking unrelated buttons.
- API correctness: exclude soft-deleted annotations by default and add `includeDeleted=true` support for UIs that render the Deleted view.
- Validation: enforce the same 1–5000 character content bounds for authenticated annotation create/update as for public shares.
- Frontend compatibility: use `@nextcloud/sharing/public` via static imports (no runtime `require()`), anchor `/s/<token>` URL parsing, and respect Nextcloud webroot when falling back to direct OCS `fetch()` calls.
- Public share typing: stop replaying keystrokes into inputs; instead make the Viewer subtree inert/ignore pointer events while the annotations drawer is open.
- Viewer/Files perf: scope the overlay auto-render observer to the Viewer/Files containers and debounce sidebar refreshes to avoid redundant full re-renders during rapid actions.
- DB/perf: add `(file_id, status)` index for `ma_annotations` and support `updatedSince` on annotations list endpoints for cheaper polling.
- CI/tests: run Playwright smoke in GitHub Actions and add unit coverage for share-token password/expiry behavior.
- **NC 33 tab registration** via the new `@nextcloud/files` v4 Node-based sidebar API (`getSidebar().registerTab()`, replacing NC 33's removed `OCA.Files.Sidebar.registerTab()`). A dedicated web component (`<mediaannotations-files-sidebar-tab>`) mounts the existing sidebar UI and reacts to `node` / `folder` / `view` / `active` property changes from the Pinia sidebar store. The legacy NC 31/32 registration path still runs; on NC 33 the legacy DOM fallback is skipped so it can't inject a phantom tab into the new tab bar.

### Changed
- API: `POST /annotations/{id}/resolve` remains as a backwards-compatible alias for `POST /annotations/{id}/accept`, but should be considered deprecated for new clients.
- **NC 33 bundle loading**: import `@nextcloud/files` statically instead of via a webpack dynamic `import()` chunk. The NC app loader only serves the init scripts declared in `appinfo/info.xml`, so the dynamic chunk silently failed to load from `/js`, `getSidebar()` never resolved, and our tab was never registered. Static import also guarantees the tab lands in the shared `_nc_files_scope.v4_0.filesSidebarTabs` registry before the NC 33 sidebar's `currentTabs` computed runs for the first time.
- **NC 33 overlay click**: the "Open annotations" overlay button inside the Viewer no longer just closes the preview. NC 33's sidebar store does NOT auto-open on `opendetails=true` in the URL (that flag only persists existing state), so the router-based fallback was closing the Viewer without opening the sidebar. The overlay now drives the Pinia sidebar store directly via `getSidebar().open(node, 'mediaannotations')` with a minimal `{ source, fileid, mime, basename }` payload, then closes the Viewer modal so the opened sidebar is visible. The `source` URL is built against `remote.php/dav/files/{uid}{encoded-path}` using `@nextcloud/paths#encodePath` so the key matches the one NC 33 emits on `viewer:sidebar:open`.
- **NC 33 active-tab race**: after opening the sidebar we re-apply `setActiveTab('mediaannotations')` a few times over ~1 s so the Annotations tab wins the race when the store switches back to the default tab while it resolves the node server-side.
- **NC 31/32 regression guard**: `registerLegacySidebarTabWithRetries()` now returns immediately on NC 33 (no wasted 250 ms polling tick, no risk of the DOM fallback firing against NC 33's new tab-bar markup).
- **NC 33 Sharing sidebar**: per-link “Media Annotations” override UI mounts again after NC33 changed the link-share DOM structure (anchor-based fallback now supports non-`<li>` entries).
- Comments sidebar UX: accepting or deleting a comment no longer scroll-jumps the thread list back to the top.
- Public share pages (`/s/<token>`) now show internal (non-public) comments as well as comments created via the share link, so external reviewers can see the full discussion context.
- Public share pages (`/s/<token>`) now reliably show the annotations button and sidebar drawer (even when the page does not render the Files Viewer `#viewer` DOM); prevent the Files-viewer overlay observer from clearing the public-share overlay, and auto-open the drawer once per token (session-scoped) for discoverability.
- Public share commenting: external users are now prompted for a name via an in-sidebar input (instead of a blocking `window.prompt`), and the public drawer now pushes the page layout (reserving space) so it doesn’t cover the shared media.
- Public share typing: when the public share page opens the Nextcloud Viewer modal by default (focus-trap), we now close it so external users can type into the name/comment fields.
- Public share typing: make Viewer close robust across locales (Close/Schließen/etc) and retry briefly if the button mounts late, so focus-trap never blocks input.
- Public share typing: keep the Viewer visible (timestamps/drawings) and route keystrokes into the last clicked name/comment field even when the Viewer focus-trap steals focus.
- Public share timestamps/overlays: infer video vs image only after the share preview media is mounted, and allow overlay rendering/drawing to find the media element outside `#viewer` on public share pages.
- Public share timestamps: enable timestamped comments when a playable `<video>` exists even if the public share page mis-reports the mimetype.
- Public share UX: only allow guests to delete their own comments (via delete receipts), keep the viewer layout reserved left of the drawer, hide the floating overlay button while the drawer is open, and tear down the public UI when the detail view closes.
- Public share bootstrap: fall back to direct OCS `fetch()` for public config when the Nextcloud router/axios globals are not ready.
- Public share deletion: disable caching for public comment lists and add a client cache-buster so guest deletions propagate immediately.
- Public share deletion: allow receipt-based "delete own comment" even when the share config disables general public deletions.
- Thread lifecycle: deleting a root comment now soft-deletes its replies as well (cascade).
- Activity stream: emit events for annotation create/delete/accept/reopen and status changes (when the Activity app is enabled).
- Developer tooling: add a minimal PHPUnit test harness (runs when installed under a Nextcloud server checkout).
- Release readiness: add App Store metadata + translations documentation; extend CI with PHPUnit (Nextcloud stable31/stable32).
- Dev environment: bump Docker Compose Nextcloud image to Nextcloud 33 (currently `33.0.1-apache` tag) and widen `info.xml` max-version to 33 for compatibility testing.
- E2E smoke: dismiss the Nextcloud first-run wizard modal and harden viewer action clicks for NC33 so smoke tests can drive the UI.
- NC33 overlay: when the legacy Files sidebar API is unavailable, clicking the overlay now falls back to navigating to the Files app with `openfile` + `opendetails` to open the annotations UI.
- Security: token-based share config endpoints no longer leak share-token existence to non-owners (return 404 instead of 403).
- Public share config: disable caching for per-token config responses.
- Public share UX: avoid mounting annotations UI when no media preview is present; fix teardown to remove timers/listeners.
- Authenticated UX: logged-in users with file update/delete permissions can delete guest/public comments, and replies to public-thread comments inherit the parent's share token.
- Sidebar composer: drawing tool buttons and the “Comment” button now align on one action row (responsive wrap on narrow widths).
- Deleted comments now keep their original text visible (server no longer overwrites content on delete).
- Comment cards: click-to-seek works reliably when clicking anywhere in the card (excluding action buttons/links).
- Drawing overlays are now time-synced to playback position instead of showing on comment hover.
- Review status block: fixed responsive layout so the title and select never overlap.
- Share sidebar: “Annotations on this link” is now a tri-state control (inherit admin default / force enabled / force disabled).
- Data integrity: annotation create rejects invalid `parentId` (must exist, same file, and same share scope for public shares).
- Public share detection: share-sidebar token parsing reuses the shared `extractShareTokenFromUrl()` helper (keeps the fallback centralized).
- CI: added GitHub Actions workflow running tests, lint, stylelint, build, PHP syntax lint, and a packaging smoke tarball on push.
- Public-share delete receipts: `deleteSecret` is now truly one-time (revoked after a successful secret-based delete).
- Sharing sidebar: hardened link-share DOM detection so the per-link Media Annotations control mounts across Nextcloud markup variants.

## [0.8.4-beta] - 2026-04-16

### Added
- Drawing overlays (per-annotation): point/rectangle/freehand overlays stored in `overlay_data` JSON and rendered as a Viewer canvas overlay on hover/selection.
- Sidebar composer support for “Draw overlay” (images and paused video frames), creating an annotation with `overlayData` alongside the comment text.
- API: authenticated and public annotation create endpoints now accept optional `overlayData` (validated JSON, size-bounded).
- Drawing tool bar: three inline icon buttons (point ●, rectangle ▭, freehand ✏) replace the old dropdown + "Draw overlay" button; clicking a tool starts the drawing session immediately so users can draw before writing their comment.
- Successful draw highlights the used tool button (`.has-drawing`); clicking it again clears the drawing. Pencil indicator icon shown inline on existing comment threads that carry a drawing overlay.

### Changed
- Files Sharing sidebar per-link UI: removed the “Allow deletions on this link” control, switched “Annotations on this link” to a checkbox that uses global admin defaults as baseline, and moved the control above the link section.
- Annotations UI: refined spacing and button sizing, and improved responsiveness for narrow sidebar widths.

### Fixed
- Share sidebar “Failed to save” for per-link settings by making share owner resolution compatible with Nextcloud’s internal share-id format.
- Sharing sidebar save feedback now uses the same toast pattern (success/danger) as the annotation actions.
- Comment threads: clicking anywhere on a timestamped comment card now seeks to its timestamp (action buttons and links keep their normal behavior).

## [0.8.3-beta] - 2026-04-16

### Added
- Public-share config can now be fetched per token (`/public/{token}/config`) to support per-share override settings.
- Share-level owner API endpoints to read/update per-link overrides (`/shares/{shareId}/config` and `/shares/by-token/{token}/config`).
- Files Sharing sidebar now shows per-link Media Annotations override controls (inherit/enable/disable, allow deletions).
- Public-share comment creation no longer requires broad “write-like” share permissions; it now works with read-only links when annotations are enabled.
- Public-share delete can be authorized via a per-comment one-time `deleteSecret` receipt (stored in browser) when deletions are enabled for that link.
- Notifications: file owners are notified on new comments and media status changes (best-effort, excludes self-notifications).
- Added Vitest coverage for public config/deleteSecret client calls and for the share-sidebar config UI (via `jsdom`).

### Fixed
- Toast notifications now have a bounded max-height so they cannot grow beyond the viewport on some themes/layouts.
- Playwright smoke tests: login selectors are robust and the media file under test is auto-selected if `NC_MEDIA_FILE` is not set/present.

## [0.8.2-beta] - 2026-04-16

### Added
- Balanced pre-commit browser smoke tests via Playwright (Husky): verifies opening a media item, opening the sidebar, and switching to the `Annotations` tab; includes a placeholder workflow for future public-share (no-login) tests via `NC_PUBLIC_SHARE_ENTRY_URL`.
- Playwright smoke test asserting toast notifications are positioned above the action button that triggered them.
- Admin settings (core declarative settings):
  - Enable Media Annotations on public share links
  - Allow deleting comments on public share links
- Public-share guest author name is now remembered in the browser per share token.
- Rate limiting for public-share annotation endpoints (protects anonymous create/delete from abuse).

### Changed
- **Roadmap:** merged outstanding CODEX review items (data integrity, docs alignment, architecture, tooling/CI, NC 33 / PHP 8.2, and milestone status) into `docs/ROADMAP.md` as the single planning backlog; noted what is already shipped for public shares vs still open.
- README: document that `npm run build` should be run after frontend edits (and after agent work on the bundle) so `build/` stays in sync with Nextcloud.
- Redesigned the **Review status** block in the annotations sidebar: card surface, vertical primary-color rail, “Workflow” kicker, and a custom-styled select aligned with light/dark Nextcloud themes (Vue `MediaStatusBadge` markup matches the vanilla sidebar).
- Public-share (`/s/<token>`) annotations UI now only mounts when enabled via admin settings.
- Prefer `@nextcloud/sharing/public` helpers for public share detection when available.

### Fixed
- **Overlay button opens correct sidebar**: when the Nextcloud Viewer is opened via a path string (`OCA.Viewer.open({ path })`), the overlay button now reads `OCA.Viewer.file` and builds a synthetic `fileInfo` with the file path, so `sidebar.open()` targets the media file instead of the parent folder. Previously `isRecord()` rejected the string, all path-resolution returned null, and `goToRoute` disrupted the Viewer ("No files provided, skipping update"). Also normalizes DAV `source` URLs via `normalizeDavPathToSidebarPath` and skips `goToRoute` while the Viewer is active.
- **Overlay button appears on first media open**: the overlay key generator now includes `filename` and `basename` as candidates (previously only checked `id`, `fileid`, `source`, `davPath`, `name`). When the Viewer is opened via a path string, the synthetic `fileInfo` only has `filename`; the old key resolved to `''` and `syncOverlay` silently exited, preventing the button from ever rendering. Also infer MIME from file extension (`.jpg` → `image/jpeg`) and extract the file ID from the URL so the synthetic `fileInfo` is fully usable without waiting for the DOM media element.
- **Overlay button positions correctly after hard reload**: when the Viewer opens on page load (e.g. `openfile=true`), the media container often has no layout yet so the overlay rendered in a fallback container (`#viewer` root or fixed-position in viewport corner). A container-upgrade poller (up to 5 s, 250 ms interval) now detects when `.viewer__file--active` gains size or a `<video>`/`<img>` element appears and re-renders the overlay inside the real media container. Previously the fallback position stayed permanently because image/video load events don't trigger the `MutationObserver`.
- **Sidebar closes when the Viewer closes**: closing the media Viewer (Escape / X button) now automatically closes the Files sidebar via `OCA.Files.Sidebar.close()`, matching default Nextcloud behavior. Previously the sidebar stayed open after the Viewer was dismissed.
- **Files app (NC 27+)**: opening annotations from the viewer when no safe WebDAV path is known now drives **`OCP.Files.Router.goToRoute`** with merged **`Router.params` / `Router.query`**, **`fileid`**, **`openfile`**, and **`opendetails: 'true'`** (per upstream Files behavior). The old call used empty params and never opened details; we also **`sidebar.open('/')` no longer runs** after a successful router hand-off, which was resetting navigation and leaving you on the admin home folder. Router is read from **`globalThis.OCP`** so it works when `window` is a stub.
- Media in subfolders (e.g. `Unterordner`) when the Viewer reports paths like `/admin/Unterordner/...`: strip the logged-in user prefix from **`/${uid}/...`** and **`/files/${uid}/...`** everywhere we build `sidebar.open()` targets and Files router `dir`, not only for the home folder segment alone (previously `/admin/Unterordner` stayed uid-prefixed and the sidebar kept resolving to the wrong place).
- Sidebar from the viewer no longer sticks on the account home folder (`/admin`-style paths): treat `/${OC.getCurrentUser().uid}` like Files root `/` when building `sidebar.open()` targets and router `dir`; read file id from `file_id` and from the Files URL (`/apps/files/files/<id>`, `openfile`, `fileid`) when the Viewer omits `id`; never call `sidebar.open()` with a bare user-folder path (that only loaded the folder, not the media file).
- Overlay / “open annotations” now always calls `OCA.Files.Sidebar.open()` after `OCP.Files.Router.goToRoute` when there is no direct path target. Previously a successful router navigation skipped `open()` entirely, so the sidebar only showed the right file if it had been opened manually before.
- Opening annotations from the overlay or tab targets the correct file: `OCA.Files.Sidebar.open()` now receives real Files/WebDAV paths again (never `/apps/files/files/<id>`, which caused WebDAV 404s and sidebar open/close loops). Directory-only `path` values with a known file id use `OCP.Files.Router.goToRoute` with `openfile` + `dir` instead; WebDAV `davPath` values are normalized to Files-relative paths; `filename` is preferred over a bare `path` when both exist.
- When the Files sidebar is already open, switching to another media item now refreshes the annotations list instead of keeping the previous file’s comments.
- Nextcloud 33+ Files sidebar compatibility: register the Annotations tab via the new `@nextcloud/files` web-component sidebar API so it reloads correctly when the selected file changes (like `Aktivität` / `Teilen`).
- Overlay button now retries rendering until the active Viewer media container exists (prevents a one-shot render from being missed when the Viewer DOM mounts asynchronously).
- Always load the `mediaannotations-init` bundle via `appinfo/app.php` so the overlay/sidebar bootstrap runs reliably in environments where Files sidebar load events are not dispatched as expected.
- Overlay button placement and behavior: scope container detection to the Viewer only, reattach from fixed fallback to the active media container once sized, hide the overlay in fullscreen mode, and ensure the overlay button can open the sidebar even when no path-like open target is available.
- Clicking the overlay comment icon now always opens the Files sidebar by using the `fileInfo` available at click time (instead of re-deriving it from Viewer state).
- Fix Files sidebar open failures in newer Viewer builds where the file path is exposed as `fileInfo.filename` (prevents `Invalid path 'undefined'` errors when opening annotations from the overlay).
- Avoid `Invalid path 'undefined'` spam by always passing a safe path to `OCA.Files.Sidebar.open()` and swallowing async open rejections during sidebar open retries.
- Fix Annotations sidebar tab registration when the frontend bundle crashed at runtime (preventing the tab from appearing).
- Prevent Files UI freezes when opening media by throttling overlay auto-render DOM observation (avoid mutation storms and noisy attribute observers).
- Fix missing sidebar comment list when Files provides legacy `fileInfo.fileid` instead of `fileInfo.id` by normalizing file id extraction across overlay + sidebar.
- Toast notifications now float above the action button that triggered them, with animated in/out transitions and success/danger coloring.
- Beautify the Open/Accepted/Deleted view toggle with a fused segmented-control style and distinct active colors.
- Fix missing global SCSS injection so UI styling applies consistently; add animated sliding indicator for the view toggle (dark-mode safe).
- Refine the view-toggle styling: color the active buttons themselves (tinted fill + colored border/text) instead of a colored background slider.
- Fix view toggle so only the current mode shows the active style (Open no longer stays highlighted after switching to Accepted or Deleted).

## [0.8.1-beta] - 2026-04-15

### Added
- `npm run scan:browser`: Playwright-based browser scan script to capture console errors and failed network requests against the local dev Nextcloud instance.
- `npm run demo:open-annotations`: Playwright script that opens a media file from Files, opens the sidebar, and switches to the `Annotations` tab.

### Fixed
- Accepted comment threads now render as a green checkmark button state instead of the "Accepted" text label.
- Re-clicking the accept (checkmark) button on an accepted thread now works by re-opening it via the `/reopen` OCS endpoint (prevents 404 errors and moves the thread back to the normal comments view).
- Re-opened threads no longer remain visible when switching to the accepted-threads view; the accepted filter is now a clear open-vs-accepted view toggle.
- Accepted threads now always render with a consistent green checkmark button background in both dark and light mode.
- Fixed missing accepted-button styling in the Files sidebar bundle so the green background reliably applies in production (not just in source SCSS).
- Deleted/accepted/open are now proper view modes (only one active) so "Deleted" view shows deleted-only.
- Delete confirmations now use an in-sidebar dialog instead of the browser confirm popup.
- Added small toast confirmations for accept, re-open, and delete actions.
- Comment text now supports clickable links for `http(s)://…` and `www.…` URLs.

## [0.8.0-beta] - 2026-04-15

### Added
- Initial Media Annotations app scaffold for Nextcloud with app metadata, bootstrap, routes, and build configuration.
- Database schema and persistence layer for threaded annotations and per-file media review statuses.
- OCS API endpoints for annotation CRUD operations and media status management.
- Files sidebar integration for supported `image/*` and `video/*` media.
- Sidebar review UI with timestamped comments, threaded replies, review statuses, and click-to-seek video navigation.
- Floating overlay button on supported media with live per-item comment counts and direct sidebar access.
- Accept workflow for annotation threads with a preferred `/accept` endpoint and backward-compatible `/resolve` alias.
- Public-share annotation support, including token-scoped read/create APIs and public-share frontend detection for `/s/<token>` pages.
- Share-aware overlay/sidebar mounting for public media review pages.
- Sidebar UX improvements including hide-accepted filtering, delete confirmation, disabled/loading states, collapsible reply boxes, and a live `Comment at mm:ss` playback hint for videos.
- Vitest coverage for overlay rendering, public-share helpers, public annotation API access, type helpers, and comment-entry behavior.
- Local development tooling with Docker Compose, Makefile targets, and Husky pre-commit test hooks.
- Project documentation covering README usage, roadmap, architecture, release flow, and changelog tracking.

### Changed
- Standardized annotation thread completion terminology from "resolve/resolved" to "accept/accepted" while keeping legacy API compatibility.
- Replaced text-based action controls with standard icon buttons for reply, accept, delete, and close interactions.
- Sidebar comment submission now uses `Enter` to submit new comments and replies, with `Shift+Enter` reserved for multiline input.
- Top-level annotation threads are now rendered in ascending video timestamp order, with untimestamped threads listed after timestamped ones.
- Overlay rendering is now decoupled from sidebar mount timing so the annotations affordance can appear as soon as supported media becomes visible.
- Sidebar opening now targets the concrete active file path from legacy `path`, `davPath`, or `source` metadata when the Files sidebar API exposes one.
- Removed references to third-party brands from app metadata and documentation.

### Fixed
- `npm run dev` dependency resolution by explicitly including the missing Vue/Webpack loader dependencies.
- `make package` so packaging no longer fails when Composer is unavailable locally.
- Local development guidance for `/settings/apps` failures caused by a non-writable `/apps` directory in the official Nextcloud Docker image.
- Test discovery so `npm test` no longer picks up packaged tests under `build/`.
- Sidebar mounting on Nextcloud pages that still use Vue 2 by replacing the fragile Vue sidebar mount path with a stable vanilla renderer.
- Sidebar tab loading reliability by also injecting on the Files `LoadSidebar` event and keeping a DOM fallback for tab registration.
- Overlay count rendering so the comment badge stays visible even when the count is `0`.
- Overlay button timing so it appears immediately when the Viewer opens instead of waiting for the sidebar lifecycle.
- Overlay visibility so the button hides while the annotations UI is open.
- Viewer/sidebar coordination so closing the Viewer also closes the Files sidebar.
- `Invalid path 'undefined'` sidebar open failures in media view by guarding `OCA.Files.Sidebar.open()` until a concrete file path is available.
- Video playback hint updates so the displayed timestamp tracks the current playback position reliably.
- Sidebar action layout so reply controls and action buttons stay aligned and readable.

### Security
- Enforced Nextcloud file permission checks for annotation reads, writes, and media status updates.
- Restricted annotation edits and deletes to the original comment author.
- Scoped public-share annotation access to the originating share token.
