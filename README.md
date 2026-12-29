# Media Annotations

Leave **timestamped feedback** on videos and images, **discuss in threads**, and track **review status**—directly inside Nextcloud. Built for teams that review visual work together (video, photo, design files).

**Version 0.9.14 declares support for Nextcloud 33, 34 and 35.** NC35's bundled Viewer has a startup race; a [separate Viewer correction](docs/NC35-WEBKIT-FIX-2026-11-16.md) passes all ten affected WebKit cases locally. The app package does not apply that dependency patch. Existing annotations, share settings and deletion receipts are retained on upgrade.

![A rectangle marks the sailboat at 0:12 in the Nextcloud video viewer.](docs/screenshots/video.png)

![A freehand stroke circles the sun at 0:04 alongside the client and editor discussion in dark mode.](docs/screenshots/image.png)

## What you can do

- **Comment on media** from the Files sidebar when you open an image or video.
- **Open media from Files** by selecting a comment in the Annotations sidebar. Timed comments open the video paused at the saved frame.
- **Reply in threads** under each top-level comment, including completed threads. Replies remain one level deep.
- **Receive comment email digests** as the file owner or assigned reviewer, with configurable batching and cooldowns. Account email preferences are respected; public-share comments are excluded. See [digest configuration](docs/COMMENT-MAIL-DIGEST.md).
- **Sketch on a frame** (point, rectangle, or freehand) on paused video or on images. Select a saved comment to display its drawing again.
- **Mark review status** on a file: none, in review, reviewed without approval, approved, old version (workflow labels your admin may use).
- **Mark comments as done or delete** comments as part of a simple review flow (within the permissions you have on the file).

### Lean review workflow

- **Done comments and approved videos are separate.** Completing a correction does not approve the media. Approval records the name and time for that file version. Only authenticated team members with write access can approve a video version after confirming the action. Guests can see the approval but cannot change it.
- **Reviews follow the file content.** A server ETag digest identifies each revision. Overwriting a file starts an unapproved review without transferring earlier comments. Internal reviewers can select earlier reviews as read-only archives and export them. Reopen the Viewer after a file changes before reviewing new content.
- **Assign an editor** from the dropdown of users with write access. Without an explicit assignment, the file owner is selected (the original uploader is not separately tracked). Changes save immediately. New comments and status changes notify that editor, falling back to the file owner if access is revoked; assignments carry to new revisions.
- **Automatic refresh** checks visible panels every ten seconds, backs off on failures and pauses during input, drafts and dialogs.
- **Import timestamped video comments** from the download menu. With write access to the current video, choose **Import comments** and paste lines such as `03:16.763 Check the cut` or select a TXT, SRT, WebVTT, CSV or JSON file. Review the selection and import once. Exact duplicates are skipped. You can undo the import before closing the result dialog. See [formats and batch API](docs/ARCHITECTURE.md#timestamped-comment-import).
- **Export feedback** from the Export dropdown, choosing all comments or only open comments, then CSV or SRT. CSV retains version, thread, timecode and status fields. SRT shows each comment for one second with its comment ID, author and text. Replies inherit the parent timestamp when untimed; comments without a timestamp start at zero. Deleted threads and comments are excluded.
- **Edit your own feedback**, including replies, using the edit button revealed on hover or keyboard focus (always accessible on touch devices). Guests use the same browser receipt as for their own deletion; clearing storage removes that ability.
- **Folder overview:** open a project folder's details and choose Annotations to see its direct media children, statuses, editors and open-comment counts.

During upgrade, existing reviews are associated with the content available at upgrade time. Historical overwrites before this feature cannot be reconstructed. Reviews on unavailable storage remain labelled “Legacy review”. The app preserves review data and does not store duplicate video files.

### Public share links

When public annotations are enabled, people with a **public file link** can open the annotations panel, enter an editable **guest name**, and join the conversation. Saved image drawings remain visible when selected, and closing and reopening the file restores the panel without a page refresh. On narrow screens, the panel includes an image preview for selected drawings.

Guests can delete their own comments and replies using the receipt stored in their browser, even when public moderation is disabled. Deleting someone else’s comment additionally requires enabled public deletions and the link’s update or delete permission. Clearing browser storage removes a guest’s stored receipts. Password-protected links work after successful Nextcloud share authentication; changing the password invalidates the old share session. Guests on an enabled public link can see open and done internal comments for the current file revision. Deleted comments and replies are available only in the signed-in review.

## What you need

| | |
|--|--|
| **Nextcloud** | 33, 34 and 35 |
| **PHP** | 8.2–8.5 on NC33/NC34; 8.3–8.5 on NC35 |
| **Database** | SQLite, MariaDB 10.11, or PostgreSQL 17 in the test matrix |

The automated CI matrix remains NC33/NC34. The separately requested [full local NC33–NC35 matrix](docs/FULL-VALIDATION-2026-11-16.md) covers backend, browser and upgrade checks, including the remaining NC35 WebKit findings. See the [NC35 requirements review](docs/NC35-REQUIREMENTS-2026-11-16.md) for compatibility details. Newer Nextcloud major versions require separate verification before the app’s compatibility range is expanded.

## Getting the app

Install **Media Annotations** from the **Apps** section of your Nextcloud (when it is published for your instance), or ask your administrator to install it from a package. Administrators who build or sideload the app themselves can follow the packaging notes in the developer documentation below.

## How to use it (everyday)

1. Open **Files** and open an **image** or **video** (including from the Viewer preview).
2. Open the **sidebar** (details) if it is not already open.
3. Choose the **Media Annotations** / **Annotations** tab.
4. Write a comment, optionally draw on the image or paused video, and use **Open**, **Done**, or **Deleted** filters to change what you see. Deleted replies remain reachable with their parent comment as context.

Focus the comment field to pause the video and hide the center play button while typing. Use **Enter** to submit and **Shift+Enter** for a new line. Click a timed comment to seek, or select an image comment to show its saved drawing. If loading fails, use the panel’s retry action.

Unsent replies and inline edits survive filter changes and refreshes within the open review panel, separately for each file revision. Closing the panel ends that draft session. Comments, replies and edits allow up to 5,000 Unicode characters; validation and save errors keep the text available for correction.

The **annotations** button on the active media preview opens the same sidebar tab. Public file links use a separate annotations panel.

## For administrators

- Enable the app under **Apps**.
- Configure defaults under **Administration → Media Annotations** (`/settings/admin/mediaannotations`):
  - Allow annotations on **public share links** (enabled by default when no value is saved; an explicitly disabled value stays disabled)
  - Allow **public deletions** for visitors with the link’s update or delete permission
- Use the **Sharing** sidebar to override these defaults per public link (inherit / enable / disable). Receipt-based deletion of a guest’s own comments remains independent of the deletion setting.

For technical deployment (zip layout, APIs, security model), see **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Development and validation

Use **Node.js 24** for development and production builds:

```sh
npm ci
npm test
npm run typecheck
npm run typecheck:e2e
npm run lint
npm run stylelint
npm run build
```

With Docker Desktop running, start a persistent local Nextcloud 34 preview (use `NC_VERSION=33` to retain NC33):

```sh
NC_VERSION=34 RUN_BUILD=1 bash scripts/ci/start-preview.sh
```

Open [localhost:18085](http://localhost:18085) and sign in with the disposable demo account described in [LOCAL-PREVIEW.md](docs/LOCAL-PREVIEW.md).

For daily local verification use **`npm run test:local`** or **`make test`**: unit tests, typechecks, lint/stylelint, tooling tests and PHP syntax, without Docker, browser matrices or upgrades. CI defaults to **Light** (PHP 8.4/MariaDB and Chromium smoke on NC33/NC34), available explicitly as `npm run test:light`. `npm run test:compatibility` adds both paths and upgrades. **Full** (24 backend and 20 browser/path combinations) runs only explicitly or before x.x.0 via `npm run test:full` or CI dispatch. Playwright covers authenticated and anonymous image/video reviews, passwords, deletion permissions, failed requests, drawings and repeated file opening. See [BROWSER-ACCEPTANCE.md](docs/BROWSER-ACCEPTANCE.md) for commands, recorded results and the remaining physical-device and accessibility release checks. Build outputs, browser sessions and generated reports are excluded from Git and release packages.

## Contributing & license

- **Developers:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (implementation guide), [CONTRIBUTING.md](CONTRIBUTING.md), [CHANGELOG.md](CHANGELOG.md).
- **Issues:** [GitHub issues](https://github.com/mb4umi/nextcloud-media-annotations/issues) (as listed in app metadata).
- **License:** AGPL-3.0-or-later — see [LICENSE](LICENSE).
