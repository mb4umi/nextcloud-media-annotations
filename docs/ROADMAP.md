# Roadmap

This file is the single place for **planned and outstanding work**.

## Bugs
- Earlier audit findings are fixed; see [NC33-IMPLEMENTATION.md](NC33-IMPLEMENTATION.md). This does not establish that the app is bug-free. Current local evidence and limitations: [LOCAL-VALIDATION-2026-10-26.md](LOCAL-VALIDATION-2026-10-26.md).
- [ ] **Release blocker — upgrade Loading loop:** user reports Media Annotations stuck in “Loading…” after an in-place Nextcloud 33 → 34+ upgrade on their server. Reproduce from an existing installation with comments, drawings, public/password shares and review statuses. Capture failed/pending annotation/status/config requests and Nextcloud/PHP logs; check migrations, entity/schema compatibility, app runtime/assets and version conflicts. Fix the confirmed cause and add one focused regression. Root cause is not yet established; do not assume orphaned annotations cause it.
  - 2026-10-26: one targeted local NC33.0.9 → NC34.0.4 upgrade with the integrated app 0.9.4 did **not** reproduce the Loading loop. A browser-created NC33 comment, seeded root/reply/drawing, review approval, editor assignment and share settings survived. Internal and public sidebars loaded before/after. No repeat run or full matrix was started. The user's server-specific cause remains open; see [UPGRADE-REPRO-2026-10-26.md](UPGRADE-REPRO-2026-10-26.md).

## Next deployment — requested 2026-10-26

- [x] **Admin navigation:** own “Media Annotations” admin section on NC33/NC34 at `/settings/admin/mediaannotations`, with the app icon. The shared “Additional settings” section is unchanged.
- [x] **Public-share default enabled:** “Enable Media Annotations on public share links” defaults to enabled for new/unconfigured installations, consistently in UI and API. Saved global values and per-share choices are preserved. A discovered NC33 checkbox save HTTP 500 is fixed with a typed settings handler.
- [x] **Focused local acceptance:** own admin navigation, unconfigured public defaults, public sidebar, persisted global disable and per-share disable passed on NC33.0.9 and NC34.0.4. Seven focused PHP tests (49 assertions) passed. See [ADMIN-SETTINGS-VALIDATION-2026-10-26.md](ADMIN-SETTINGS-VALIDATION-2026-10-26.md). No full matrix.
- [ ] **In-place upgrades (“flying updates”):** fix and verify the Loading loop above with a representative NC33 → NC34 installation. Treat later major upgrades separately; declared app compatibility now extends to NC35, but this does not establish an NC34 → NC35 server upgrade test. Keep local verification short: `npm run test:local` plus one targeted upgrade reproduction, without the full browser/database cross-product.
- [ ] **Orphan cleanup on the affected server:** the implementation and backend tests are integrated. First inspect with `occ mediaannotations:cleanup-orphaned-annotations --dry-run`; review results before running the cleanup without `--dry-run`. Verify a subsequent dry-run is empty and existing-file annotations remain intact. No cleanup has been run on the user's server. The repair step reports only; it does not clean automatically.
- [ ] **Publish to the Nextcloud App Store:** after the upgrade blocker is resolved and the user has tested locally, prepare the version/changelog/compatibility and listing assets, complete the selected release checks in CI, push the approved source state, build and sign the verified package, publish its matching GitHub release/tag and submit the signed release through the Store. Verify installation and upgrade through the Store. See [RELEASE.md](RELEASE.md) and [APPSTORE.md](APPSTORE.md). Nothing has been published yet.

Order: diagnose/fix the upgrade blocker → admin/default changes → short local checks and targeted upgrade test → user acceptance → signed release and Store publication. The two recorded Chromium timeouts remain unresolved test instability and must not be described as proven application defects or as a green full matrix.

## manual additions



---

## Admin and product settings

Admin declarative settings already cover **global** public-share behavior (enable annotations on `/s/<token>`, allow public deletions). Still to consider:

- [ ] Broader **Admin** section polish (copy, defaults, links to docs).

---

## Data integrity and thread lifecycle (from CODEX)

- [x] **Thread delete semantics**: deleting a root thread cascades soft-delete to its replies.
- [ ] **Public API parity**: authenticated users have **`/reopen`**; public routes do not. Comment completion is now labelled Done. Add public reopen (with policy checks) if product should match logged-in behavior.

---

## Architecture and integration hardening
- [ ] **Public share detection**: continue preferring `@nextcloud/sharing/public` (`isPublicShare`, `getSharingToken`) where the runtime supports it; keep a narrow fallback only if required.

---

## Tooling, CI, and tests

- [x] **ESLint**: TypeScript-first parameter documentation rules; release checks reject lint warnings.
- [x] **PHP tests**: add PHPUnit harness + unit tests for public delete receipts, authenticated delete permissions, and reply share token rules.
- [x] **Makefile**: `test-php` runs PHPUnit (when placed under a Nextcloud server checkout).

---

## Nextcloud version compatibility

- [x] **NC35 support:** declared maximum raised to 35 after focused verification in the persistent `ma-nc35-preview` on `localhost:18090`, pinned to official NC35.0.2. Activation requires no force flag. The automated CI matrix remains NC33/NC34. See [NC35 verification](NC35-VALIDATION-2026-11-15.md).
- [x] **NC33 and NC34**: minimum remains 33, with NC35 now included. The typed Files API replaces legacy registration and synthetic sidebar tabs.
- [x] **PHP 8.2+**: retained as the Nextcloud 33 supported floor; Light uses 8.4; explicit Full covers 8.2–8.5.

---

## Milestone 0: Foundations (done)

- [x] App skeleton: `appinfo/info.xml`, routes, Application bootstrap
- [x] Build tooling: webpack, TypeScript, ESLint, Stylelint
- [x] Local dev: Docker Compose with Nextcloud 33 + MariaDB
- [x] Makefile: dev, build, lint, package, sign targets
- [x] Project docs: README, CHANGELOG, ARCHITECTURE, RELEASE, ROADMAP, CODEX

---

## Milestone 1: Data model and APIs (done)

- [x] Database migration: `ma_annotations` (threads, timestamps, `overlay_data` placeholder)
- [x] Database migration: `ma_media_statuses` with unique `file_id`
- [x] Entities: `Annotation`, `MediaStatus`
- [x] QBMapper classes with file-based queries and thread support
- [x] Services: `AnnotationService`, `MediaStatusService`
- [x] OCS controllers: `AnnotationApiController`, `StatusApiController`, `PublicAnnotationApiController`, `PublicConfigController`
- [x] Files integration listeners and initial state bootstrap

---

## Milestone 2: Files and Viewer UX

The live renderer is split into session, loading, rendering, media control, and shared feedback. The unused Vue implementation has been removed.

- [x] Sidebar registration using the typed Nextcloud 33 Files API.
- [x] Auto-enable for image/* and video/* (and public share when globally enabled)
- [x] Threaded comments, timestamps, seek, accept, reopen (authenticated), soft-delete
- [x] Review status UI (sidebar workflow block)
- [x] `playerSync.ts`, annotation APIs, overlay button with Viewer scoping

---

## Milestone 3: Share-aware collaboration (in progress)

**Done (high level):**

- [x] Public share OCS endpoints scoped by token (read / create / delete per policy)
- [x] Global admin toggles: enable public annotations; allow public comment deletions
- [x] Anonymous rate limiting on public annotation endpoints
- [x] Guest author name remembered client-side per share token (when implemented in bundle)
- [x] Public share UX: annotations UI mounts reliably on `/s/<token>` pages even when the standard Files Viewer sidebar/`#viewer` DOM is not present (custom drawer + overlay button).
- [x] Public share UX: external users can comment with a required guest name field (no `window.prompt`), and the drawer reserves space so it doesn’t cover the media preview.

**Still open:**

- [x] **Activity app integration** (optional): publish annotation/status events into Activity stream + settings (notifications are already implemented).
- [x] **Public delete policy**: moderation requires enabled annotations, the deletion switch, and share UPDATE/DELETE permissions. Receipt-based self-deletion is independent of that switch.
- [x] Password links work after core share authentication; changing the password invalidates the session.

---

## Milestone 4: Drawing overlays (done)

- [x] Canvas overlay for paused video frames and images
- [x] Tools: point, rectangle, freehand
- [x] Normalized coordinates in `overlay_data` JSON
- [x] Render overlays on hover / selection

---

## Milestone 5: Release and portal readiness (planned)

- [x] App Store metadata: repo-side checklist/doc added (portal screenshots still required)
- [x] Translation / Localization: documentation added (template generation via Nextcloud translation tooling)
- [x] Certificate signing request and signed tarball workflow (documented in `docs/RELEASE.md`)
- [x] Install / upgrade matrix: documented in `README.md` (NC33 and NC34)
- [x] CI coverage: add PHPUnit job running under matching NC33/NC34 release harnesses, with explicit Full covering PHP 8.2–8.5 and SQLite/MariaDB/PostgreSQL

---

## Later product ideas

Priority-style list merged from the old roadmap and CODEX recommendations:

- Extended search and filters for annotation / review data
- Richer **Activity** stream for comments, accepts, and status changes
- @mention notifications with deep link to timestamp
- PDF annotation (beyond raster video/images)
- Version comparison for `old_version` status

## Lean review release 0.9.0

- [x] Separate done comments and version-specific video approval.
- [x] ETag-bound reviews and read-only internal archives.
- [x] Responsible editor assignment and notifications.
- [x] Visible-panel polling, small CSV export and own-feedback editing.
- [x] Folder review summaries using the existing Files sidebar.
- [x] Exact Node 24 runtime, central verification/packaging and signed release preparation.

Store publication and manual physical-device/accessibility certification remain separate release steps.

## Release 0.9.3

- [x] Shared pinned NC33/NC34 configuration and separate persistent previews.
- [x] Light/Compatibility/Full profiles; no automatic Full on local commits or PRs.
- [x] Single CI runtime build, stable Light completion check and commit/hash-bound signing evidence.
- [x] Cleanup inventory and historical documentation separation.
- [x] Complete local compatibility and app/server upgrade certification; evidence locations and limits are recorded in `docs/VALIDATION-0.9.2.md`.
- [ ] Enable required Light branch protection if repository plan permits.
