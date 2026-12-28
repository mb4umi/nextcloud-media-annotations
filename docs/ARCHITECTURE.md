# Architecture & implementation guide

**This is the main technical reference** for anyone working on Media Annotations (code, reviews, or deep troubleshooting). The [README](../README.md) is aimed at end users and admins; it only summarises behaviour and points here for internals.

---

## Table of contents

- [Purpose and moving parts](#purpose-and-moving-parts)
- [Runtime surfaces](#runtime-surfaces-where-the-ui-lives)
- [High-level system diagram](#high-level-system-diagram)
- [Backend](#backend)
- [Data model](#data-model)
- [Permission and security model](#permission-and-security-model)
- [Frontend architecture](#frontend-architecture)
- [Overlays and drawing](#overlays-and-drawing)
- [Bootstrap and script injection](#bootstrap-and-script-injection)
- [API surface (OCS v2)](#api-surface-ocs-v2)
- [Build, packaging, and CI](#build-packaging-and-ci)
- [Repository layout](#repository-layout)
- [Further reading](#further-reading)

---

## Purpose and moving parts

Media Annotations is a **Nextcloud server app** (`appinfo/`, `lib/`) plus a **single webpack bundle** (`js/mediaannotations-init.js`) that:

- Adds an **Annotations** tab to the Files sidebar for `image/*` and `video/*`.
- Shows a **floating “open annotations” control** on the Viewer when media is open.
- On **public share** pages (`/s/<token>`), can show a **drawer-style** annotations UI when the feature is enabled by policy.
- Persists **threaded comments**, optional **video timestamps**, optional **drawing overlays**, and per-file **review status** via OCS APIs and the database.

The same TypeScript entrypoint (`src/init.ts`) registers all surfaces; behaviour branches on URL context (Files vs public share).

---

## Runtime surfaces (where the UI lives)

| Surface | User context | Key implementation |
|--------|----------------|-------------------|
| **Files sidebar tab** | Logged-in, Files app, supported mime | `@nextcloud/files` `getSidebar().registerTab` + `<mediaannotations-files-sidebar-tab>` (NC 33). Delegates to the imperative renderer in `src/sidebar/mountSidebar.ts`. |
| **Viewer overlay** | Logged-in or public detail view with media | `src/sidebar/overlayButton.ts` mounts `.ma-overlay` beside the active Viewer media container; handles **native fullscreen** by re-parenting into `document.fullscreenElement` when needed. |
| **Public share drawer** | Anonymous / guest on `/s/<token>` | `src/init.ts` (`registerPublicShareUI`) mounts a slide-out drawer; coordinates with Viewer focus and NC 33 Viewer DOM. |
| **Sharing sidebar** | Owner configuring a link | `src/share/shareConfigUi.ts` injects per-link controls (inherit / enable / disable annotations, deletions where applicable). |

Only the typed Nextcloud 33 sidebar API is registered. The Viewer integration resolves a complete DAV Node and uses the active Files context.

---

## High-level system diagram

```
  Files Viewer + Sidebar                Public share page
  (authenticated)                       (/s/<token>)
        |                                      |
        v                                      v
 +-------------+    overlay bus     +----------------------+
 | init.ts     | <--------------->  | same bundle +       |
 | mountSidebar|                    | publicShare / drawer |
 | overlayBtn  |                    +----------+-----------+
 +------+-------+                               |
        |                                       v
        v                               OCS (token scoped)
 +-------------+       OCS v2 JSON      +-------------------+
 | Controllers | <--------------------> | AnnotationService |
 | (see APIs)  |                         | MediaStatusService |
 +------+------+                         | Share/Public config|
        |                               +---------+---------+
        v                                         |
 +-------------+                                 v
 | QBMapper    |                         +-------------------+
 | entities    |                         | ma_* tables       |
 +-------------+                         +-------------------+
```

---

## Backend

- **App entry:** `lib/AppInfo/Application.php` — registers event listeners, declarative admin settings, notifier.
- **Listeners:**
  - `LoadSidebarListener` — injects init script + styles when the Files sidebar loads (`LoadSidebar`).
  - `LoadPublicShareScriptsListener` — injects bundle on public share template (`BeforeTemplateRenderedEvent` from Files_Sharing).
  - `LoadAdditionalScriptsListener` — injects the Files initialization script via `LoadAdditionalScriptsEvent`, before tab availability is computed.
- **Controllers (OCS):** `AnnotationApiController`, `StatusApiController`, `PublicAnnotationApiController`, `PublicConfigController`, `ShareConfigController` — see [`appinfo/routes.php`](../appinfo/routes.php).
- **Services:** `AnnotationService`, `MediaStatusService`, share/token helpers, activity/notification helpers.
- **Declarative admin settings:** `lib/Settings/AdminDeclarativeSettings.php` — toggles for public annotations and public deletions (stored in app config).

---

## Data model

### `ma_annotations`

Threaded comments on a file. Key columns: `file_id`, `user_id` (nullable for guests), `author_name`, `content`, `timestamp_ms` (video anchor), `parent_id`, `status` (`open` \| `accepted` \| `deleted`), `overlay_data` (JSON string for drawings), `share_token` (nullable; set for rows created via a given public link), timestamps, legacy `resolved_by` / `resolved_at` (accept workflow).

Indexes include `(file_id)`, `(file_id, parent_id)`, `(file_id, status)`, `(share_token)`.

### `ma_media_statuses`

One workflow row per file: `status` (`none`, `in_review`, `reviewed`, `old_version`), `updated_by`, `updated_at`.

### `ma_share_settings`

Per-share overrides (e.g. force enable/disable annotations on a specific link), keyed by `share_id` with a unique constraint.

---

## Permission and security model

**Authenticated (Files):**

- Read annotations: file read permission.
- Create / edit own / delete own: file write permission (with server-side author checks).
- Accept/reopen threads: as per product rules in `AnnotationService`.
- Status changes: file write.

**Public shares (enabled by default with admin and per-link controls)**

- Token-scoped list/create/edit/delete endpoints with rate limiting. Lists cover open and done comments for the current file revision, including internal feedback and feedback from the current link.
- Guests supply `authorName`. Their browser can use the receipt returned at creation to edit or delete their own comment independently of the moderation setting.
- Config endpoints do not leak token validity to non-owners (404 vs 403 discipline — see controllers).

Details evolve in code; treat `lib/Service/*` and public controllers as source of truth for edge cases.

---

## Frontend architecture

### Sidebar (`mountSidebar.ts`)

- Fetches annotations + (when not public) media status; renders filter row, threads, composer, drawing tool strip.
- **Video vs image:** `isVideo` is driven by MIME (`isVideoMime`) and, for non-image MIME only, may consider presence of a `<video>` (public pages can mis-report MIME). The public drawer also watches for a late active Viewer video for up to eight seconds when the initial media looks like an image.
- **Drawing tools:** call `startDrawingSession()` from `src/overlays/drawingSession.ts` (see §8).
- **Overlay preview while browsing comments:** `emitOverlaySet` / `emitOverlayClear` via `src/overlays/overlayBus.ts`; `viewerCanvasOverlay.ts` renders read-only canvas aligned to the media.

### NC 33 sidebar registration

- Static import of `@nextcloud/files` in the bundle (no async chunk: NC app loader does not reliably serve extra chunks).
- Web component `src/sidebar/sidebarTabElement.ts` bridges Pinia `node` updates to `mountSidebar`.

### Viewer overlay (`overlayButton.ts`)

- Resolves a **container** near the active media: `.viewer__file--active`, video parent, image parent, or `#viewer` root; public pages use preview-root heuristics.
- **Overlay stacking:** high z-index so controls sit above Viewer chrome; fullscreen path walks up from replaced elements (`<video>`, `<img>`) to a host that can contain DOM children.

### Public share (`init.ts`, `shareConfigUi.ts`)

- Detects detail view (`openfile` / `opendetails`), infers mime from DOM when needed, avoids stealing video controls from the Viewer while the drawer is open (see changelog for NC 33 focus/pointer fixes).

### Player sync (`src/services/playerSync.ts`)

- Binds to Viewer `<video>` for timestamps and seek.
- **Do not** use “any `<video>` on the page” to infer image files as video; sidebar logic gates that for `image/*`.

---

## Overlays and drawing

### Data format (`overlay_data`)

Normalised **0–1** coordinates in JSON (schema v1). See `src/overlays/overlayData.ts` — tools: `point`, `rect`, `freehand`; optional `frameTimeMs` for time-synced display on video.

### Interactive drawing (`drawingSession.ts`)

- **Problem addressed (NC 33):** the Viewer’s image zoom/pan layer can sit above in-tree overlays and capture pointer/wheel.
- **Approach:** during a session, mount `ma-overlay-draw--toplayer` on **`document.body`** with **`position: fixed`**, geometry from **`getViewerMediaRect()`** (`src/overlays/overlayViewerDom.ts`), **`touch-action: none`**, high z-index, **non-passive** pointer listeners with `preventDefault` / `stopPropagation`, and a **capture-phase `wheel`** blocker so pinch/zoom does not steal the gesture.

### Media rect / DOM (`overlayViewerDom.ts`)

- Prefer real `<video>` / `img.viewer__content`.
- Else **largest visible `<img>`** inside `.viewer__file.viewer__file--active` (filters out small chrome icons).
- Else fall back to active file or public preview container rects.

### Read-only preview canvas (`viewerCanvasOverlay.ts`)

- Positions using **`getViewerMediaRect()`** (aligned with drawing/session geometry).
- **`ResizeObserver`** watches media element or active file container + overlay parent.

---

## Bootstrap and script injection

1. `Application::register()` wires listeners and settings.
2. Files: `LoadSidebar` → init bundle + initial state.
3. Public: `BeforeTemplateRenderedEvent` → init bundle for `/s/*` flows.
4. `src/init.ts` runs once per page load: registers sidebar APIs, overlay auto-render, public UI when applicable.

Styles ship through the webpack pipeline (**style-loader** injects SCSS from `css/styles.scss` into JS); there is **no** separate `sidebar.css` in `appinfo` (removed to avoid 404s).

---

## API surface (OCS v2)

Base path: `/ocs/v2.php/apps/mediaannotations/api/v1` (JSON OCS envelope).

| Area | Examples |
|------|-----------|
| Authenticated annotations | `GET /annotations/{fileId}`, `POST /annotations`, `POST /annotations/batch`, `POST /annotations/batch/undo`, `PUT/DELETE /annotations/{id}`, `POST …/accept`, `POST …/resolve`, `POST …/reopen` |
| Authenticated status | `GET/PUT /status/{fileId}` |
| Public (token) | `GET/POST /public/{token}/annotations`, `PUT/DELETE /public/{token}/annotations/{id}` |
| Public config | `GET /public/config`, `GET /public/{token}/config` |
| Share owner overrides | `GET/PUT /shares/{shareId}/config`, `GET/PUT /shares/by-token/{token}/config` |

Full list: [`appinfo/routes.php`](../appinfo/routes.php).

### Timestamped comment import

Added 2026-12-23 23:04–23:15 +01:00 in the local 0.9.13 development build based on `130c88c`.

In a signed-in video review, open the download menu and select **Import comments**. Paste one timecode and comment per line, or choose a UTF-8 file up to 2 MiB. The preview accepts elapsed minutes (`03:16`), hours (`01:03:16`) and optional fractional seconds (`.763` or `,763`). It also accepts SRT and WebVTT cue starts, CSV with `Timecode` and `Comment` columns, a JSON array or a JSON object with an `annotations` array. The dialog checks a JSON envelope's file ID and revision when supplied. Each entry becomes an independent open comment under the signed-in account. CSV replies are flattened. The importer ignores assignment, authors, approval state and drawings. Untimed CSV rows require a timecode before import.

The preview excludes matching text within less than one second by default. Review those suggestions and select intentional repetitions. Exact matches against active top-level comments at the same millisecond, including completed comments, are always skipped. Fix invalid rows before submission. The player supplies the duration when available. If it is unknown the dialog warns the reviewer.

**Agent workflow.** Use authenticated OCS JSON with `OCS-APIRequest: true`, `Accept: application/json` and `Content-Type: application/json`. The paths below are relative to `/ocs/v2.php/apps/mediaannotations/api/v1`.

1. Read `GET /annotations/{fileId}`. Check `ocs.data.canWrite` and pin `ocs.data.currentVersion` for the intended video. Stop if the video has changed since the cue sheet was prepared.
2. Send one `POST /annotations/batch` with that exact revision. Include `durationMs` when known. The API checks the supplied duration and does not decode the video.

```json
{
  "fileId": 256,
  "mediaVersion": "<currentVersion>",
  "durationMs": 2729000,
  "annotations": [
    { "timestampMs": 196763, "content": "„Im Sportladen.“" },
    { "timestampMs": 413013, "content": "„Marie reicht Chris einen Schuh.“" }
  ]
}
```

3. Read `ocs.data.ids` in insertion order, `skipped` as zero-based input indices and `receipt` for undo. HTTP 201 indicates newly created rows. HTTP 200 with no IDs means every entry was skipped. A lost response can be retried against the same revision. The retry skips stored exact matches, but cannot recover a lost receipt. Nearby timecodes remain distinct through the API.
4. To undo, send `POST /annotations/batch/undo` with `fileId`, `mediaVersion`, the full `ids` array and the original `receipt`. This soft-deletes the caller's unchanged, open imported comments together. It requires delete permission. If the file changed or a comment was edited, resolved, deleted or answered, the operation fails without deleting the remaining comments. The dialog keeps the receipt until it closes.

Each request accepts 1–500 entries with an integer `timestampMs` starting at zero and trimmed `content` of 1–5,000 characters. Invalid rows reject the entire batch (400). Access checks and version checks also apply to undo (403 or 409). Import and undo use a transaction per batch. Only a nonempty import triggers the activity and notification summary and the existing email scheduling policy. Undo cannot recall notifications already delivered.

---

## Build, packaging, and CI

| Task | Command / location |
|------|-------------------|
| Production JS | `npm run build` → `js/mediaannotations-init.js` (and LICENSE sidecar). |
| Dev watch | `npm run dev` |
| Unit tests | `npm test` (Vitest, `test/`) |
| Lint | `npm run lint`, `npm run stylelint` |
| **Manual release zip** | `./scripts/deploy/package-release.sh` → `build/deploy/nextcloud-media-annotations.zip` (runtime tree `mediaannotations/`). Env: `RUN_BUILD=0` to skip webpack, `ZIP_NAME` / `APP_ID` to override. |
| Maintainer upload | `./scripts/deploy/minimal-deploy.sh` — runs `package-release.sh` then SFTP (expects `expect`; project-specific host/credentials via env). |
| CI | `.github/workflows/ci.yml` — shared runtime, profile-selected backend/browser/upgrade jobs and the Light completion check. `scripts/ci/run-profile.mjs` uses the same profiles locally. |

The `build/` output directory is gitignored; zips are produced locally when you run the packaging script.

---

## Repository layout

| Path | Role |
|------|------|
| `appinfo/` | `info.xml`, `routes.php` |
| `lib/` | PHP: `AppInfo`, `Controller`, `Db`, `Listener`, `Migration`, `Service`, `Settings`, `Notification`, `Activity` |
| `src/init.ts` | Frontend bootstrap |
| `src/sidebar/` | Sidebar tab element, `mountSidebar`, overlay button, viewer helpers |
| `src/share/` | Sharing sidebar integration |
| `src/overlays/` | Drawing session, canvas overlay, DOM helpers, overlay bus |
| `src/services/` | REST/OCS clients, player sync, linkify |
| `css/styles.scss` | Global / sidebar / public / overlay styles (bundled) |
| `e2e/` | Playwright specs and helpers |
| `scripts/` | E2E runner, CI helpers, deploy scripts |
| `docs/` | This file, `ROADMAP.md`, `RELEASE.md`, screenshots |

---

## Further reading

- [NC33-IMPLEMENTATION.md](./NC33-IMPLEMENTATION.md) — audit fixes, validation results and release gates.
- [ROADMAP.md](./ROADMAP.md) — planned work and backlog framing.
- [RELEASE.md](./RELEASE.md) — signing, App Store packaging checklist.
- [CONTRIBUTING.md](../CONTRIBUTING.md) — how to contribute.
- [CHANGELOG.md](../CHANGELOG.md) — version history.

When you change behaviour that admins or integrators notice, update **CHANGELOG** in the same change.

## Nextcloud 33 baseline

As checked on 2026-12-12 12:24:38 +01:00, the existing 0.9.13 manifest at `918b3e4` declares Nextcloud 33–35. Automated CI covers NC33 and NC34. NC35 remains a separate local compatibility preview. Use Node.js 24 for development and production builds. The Files tab uses the typed `getSidebar()` API and resolves a complete DAV Node before opening it. There is no legacy OCA sidebar registration or synthetic DOM tab.

As of 2026-12-12 12:22:17 +01:00, `reviewSession` owns the requested selection, pinned Viewer revision, thread drafts, queued refreshes and polling. It validates revision metadata before publishing a snapshot. `reviewHeader` binds approval, assignment and export to that snapshot. `mountSidebar` coordinates the composer, media and rendering, and `sidebarView` draws the threads. Disposing the panel stops polling and prevents late responses from changing the current UI. See the [design decisions and validation record](REVIEW-ARCHITECTURE-AUDIT-2026-12-12.md).

Public password authentication follows Nextcloud's `public_link_authenticated_frontend` session entry: a token must be associated with its current password hash. Password changes invalidate old sessions. Public token configuration adds `canModerateAnnotations`; it requires enabled annotations, the deletion setting, and UPDATE or DELETE share permissions. Receipt-based self-deletion remains available without that setting. Deletion and receipt revocation are transactional.

`updatedSince` is an inclusive Unix timestamp in **seconds**. Authenticated delta consumers must request `includeDeleted=true`, retain existing parents, and merge root/reply records by annotation ID. The boundary can repeat records. The public list ignores `includeDeleted` and always excludes deleted comments and replies. Public clients should refresh the full list to reflect removals. An annotation's `timestampMs` is a playback timestamp in milliseconds.

Public annotation records explicitly allow `id`, `authorName`, `content`, `timestampMs`, `parentId`, `status`, `overlayData`, `createdAt`, `updatedAt` and `belongsToCurrentShare`, plus `isGuest` to distinguish a guest from an account replying on a public thread. A successful create returns the new `deleteSecret` once. The initial insert stores its hash. Since 2026-12-12 12:15:21 +01:00 the client supplies `X-MediaAnnotations-Receipt` on guest self-deletion. The server still accepts the older `deleteSecret` parameter. The list envelope carries the revision and public review status, including the approval name and time when present.

Both tar and ZIP packages use `scripts/stage-package.mjs` to stage only runtime files, translations, LICENSE, README, and built dependency license notices. Patch release approval requires Light and reproducible packaging on the release commit; x.x.0 requires explicit Full. The 0.9.2 compatibility profile covers NC33/NC34, both paths and app/server upgrades.

## Versioned review workflow (0.9.0)

`media_version` is a SHA-256 digest of the server Node ETag. Annotation reads and creates are scoped to that revision. Clients send the revision they loaded; stale creates and authenticated approvals return HTTP 409. Earlier internal reviews are read-only, with drawings/time seeks disabled because the Viewer contains current media. Guests see the current revision only.

Migration `000900` extends the existing annotation/status tables, changes status uniqueness to `(file_id, media_version)`, and records editor UID and approval name/time. Existing available files are snapshotted during upgrade; unavailable files retain `legacy` until explicitly archived. The migration cannot infer content history predating the feature.

Existing `accepted`/`accept`/`resolve` wire values stay compatible but mean **done comment** in the UI. `approved` is a distinct media status. Authenticated writes require existing file permissions; editor assignment additionally checks the target user's write access. Approval requires an authenticated user with file write access and the current revision; guests can read approval state but have no approval endpoint. Public edits require the matching share/file and a valid hashed creation receipt.

New endpoints: `PUT /status/{fileId}/editor`, `GET /folders/{folderId}/reviews`, `PUT /public/{token}/annotations/{id}`. Existing internal GET annotation/status endpoints accept `mediaVersion` for archived reads. Public responses omit editor/user assignment metadata. Folder summaries contain direct, readable media children only.

Polling is serialized, visibility-aware and disposed with its sidebar session. Background refresh avoids active editors/drafts/dialogs and preserves scrolling/selection. CSV is generated from the same authorized annotation API, with formula neutralization and UTF-8 BOM. No new external service or video transcoding dependency is introduced.
