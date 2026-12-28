# Video comment import validation

All times below are on 2026-12-23 in CET (+01:00). All results cover Media Annotations **0.9.13**, commit `130c88c8a1d92ce1c4c8c40d6a4c4f4d949dc420` with local, unreleased changes to comment import, undo, notifications, CSV precision, preview configuration and tests. The release version and CI server range are unchanged.

## Docker previews

The requested three persistent Compose projects ran against MariaDB 10.11. Each API timing is one local HTTP request from the test client through the complete response, including authentication. Each request contained 27 distinct synthetic comments and an additional exact repeat. The browser checks used a separate two-second video with 27 positions and independently checked an import followed by undo.

| Nextcloud | PHP | API test window | 27 inserts | Playwright 1.59.1 test window | Desktop / mobile Chromium |
|---|---|---|---:|---|---|
| 33.0.9 | 8.4.26 | 23:13:48–23:13:58 | 284 ms at 23:13:53 | 23:16:04–23:16:36 | Pass / pass |
| 34.0.4 | 8.5.11 | 23:13:58–23:14:18 | 389 ms at 23:14:08 | 23:16:36–23:17:02 | Pass / pass |
| 35.0.2 | 8.5.12 | 23:14:18–23:14:28 | 309 ms at 23:14:23 | 23:17:02–23:17:24 | Pass / pass |

- 23:02–23:05 — Verified original database associations for NC34 and NC35 by instance ID, backed up the NC35 database and updated its installed app from 0.9.4. [Preview workflow](LOCAL-PREVIEW.md).
- 23:08–23:09 — The first NC33 request persisted its rows but returned an empty 201 body. Encoded the binary undo receipt as hex, corrected the activity provider signature and confirmed JSON replies on all three servers at 23:09:24–23:09:42.
- 23:13:48–23:14:28 — Direct API tests verified authentication, old revisions, invalid rows, oversize batches, all-or-nothing validation, exact text and millisecond readback, retries, concurrent duplicate submissions, partial receipt rejection, undo, second undo rejection, edits, replies and concurrent reply versus undo. In each simultaneous test undo finished first and the reply was rejected. Separately, an existing reply blocked undo.
- 23:14–23:15 — Checked the dark, narrow NC34 preview with an unsent sample. Automated width checks on NC33 found three extra pixels from the default textarea margin. Removed the margin and repeated the checks on the final build.
- 23:16:04–23:17:24 — [Browser test](../e2e/acceptance/comment-import.spec.ts) passed on all six targets. Checks include download menu and four existing export controls, focus and Escape, safe text display, file previews for CSV/SRT/WebVTT/JSON, selection, duplicates, millisecond request bodies, visible comments, undo, a 27-row submission and repeat detection. Each run uploaded its own DAV fixture with overwrite protection and removed it through WebDAV in a finally block.
- 23:17:32–23:17:33 — All three installed JS bundles matched the build SHA-256 `89e67624442c34e4903d9c4c5c5438abc3d68860b99cd30d830cc12504eba8a1`. Original ID ranges retained 69, 17 and 16 annotation rows respectively. No test video remained in active Files. Normal trash and associated test history were left intact.

## Local checks

- 23:13:42 — Checked both JavaScript translation catalogs against their JSON files.
- 23:15:35–23:15:40 — Production webpack build passed using Node 24.19.0.
- 23:15:40–23:16:06 — `npm run test:local` passed with 187 frontend tests including the 27 source timecodes, 14 tooling checks, TypeScript for app and browser tests, ESLint, Stylelint and syntax checks for 74 tracked PHP files.
- 23:15:49 — Both new PHP files passed separate syntax checks. PHPUnit 11.5.57 on host PHP 8.6.1 passed 16 tests with 89 assertions across AnnotationApiControllerTest, AnnotationServiceTest and AnnotationBatchServiceTest using copied NC34.0.4 interfaces and mocks. Includes write permissions, one notification and activity per import, failed insert rollback, changed comments and mail scheduling. No server test bootstrap ran on persistent data.

The scope was the local feature workflow. Other database engines, Firefox, WebKit and delivery to a real email account were outside these runs. No production service or public link received comments.
