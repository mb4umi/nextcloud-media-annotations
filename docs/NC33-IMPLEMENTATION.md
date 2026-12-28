# Nextcloud 33 implementation and validation

This is the historical NC33 audit for 0.8.7. Its release gates and test totals describe that earlier source state. Current support is NC33–34; use [RELEASE.md](RELEASE.md) and [BROWSER-ACCEPTANCE.md](BROWSER-ACCEPTANCE.md) for the current Light/Compatibility/Full policy. At the time of this audit, the supported server range was Nextcloud 33 only. PHP 8.2 remains the minimum; Node.js 24 is required for the current Files SDK. Existing migrations, stored data, and external API aliases are retained. This change is not a published release.

## Audit findings

| # | Implemented correction | Regression coverage |
|---|---|---|
| 1 | Visible public inputs; move the drawer into the active Viewer focus scope | DOM and anonymous browser input checks |
| 2 | Shield keyboard events in bubbling after composer handlers | Enter/Shift+Enter DOM tests and browser submission |
| 3 | Save a complete, editable guest name on submission | Character-by-character DOM/browser input |
| 4 | Determine reply visibility from the root thread status | Accepted-reply DOM/browser tests |
| 5 | Include deleted replies with parent context | DOM/browser Deleted view |
| 6 | Offer receipt-based reply self-deletion independently of moderation | DOM permissions and PHP controller tests |
| 7 | Expose and use server-computed `canModerateAnnotations` | Share-policy matrix and DOM permissions |
| 8 | Select, highlight and display saved image drawings | DOM selection and reopen/drawing browser test |
| 9 | Reject failed loads and show a retry action | Loading and refresh-queue tests |
| 10 | Retain invalidations while loading and fetch the latest filter | Deferred fetch and queue tests |
| 11 | Preserve installation roots and decode DAV paths once | DAV Node/path tests with spaces and percent signs |
| 12 | Reject deleted parents and replies as parents; allow accepted roots | PHP service tests |
| 13 | Query delta boundaries inclusively in Unix seconds | Actual database mapper integration test |
| 14 | Delete root/replies and revoke receipts in one transaction | Actual database rollback/cascade integration tests |
| 15 | Use empty-cookie anonymous browser contexts | Public image/video and password browser tests |
| 16 | Fail unreachable smoke instances in CI | Checked exit 1 in CI and 0 locally |

Additional browser findings corrected during implementation: DAV stat must request detailed Nextcloud properties; closing the Viewer immediately after opening the sidebar races its router; media selection must ignore preloaded neighbouring Viewer files. Expanded browser acceptance also corrected mobile Files-preview drawing geometry, short sidebar scrolling, public filter/close-button overlap, dialog focus navigation, late/replaced video subscriptions and Viewer focus theft during sidebar opening. The official Files tab owns its node lifecycle so Viewer observers cannot discard active drafts.

## Architecture and runtime

- The typed Files sidebar receives a complete DAV Node and retains the active Files folder/view context. Legacy registration and synthetic tabs are removed.
- `mountSidebar` manages a disposable session/composer/media state; `sidebarView` renders threads; `refreshQueue` coalesces loads; `feedback` provides shared abortable dialogs/toasts.
- Disposed sessions cannot update the current view. Drawings, dialogs, timers and media subscriptions are cleaned up. Playback listeners/animation frames replace idle media polling.
- Public access to password links requires Nextcloud's token-to-current-password-hash session entry. Owners configure their links through authenticated ownership checks without requiring a guest share session. Password changes invalidate prior authentication. Public controllers use sessions and resolve each share once per request.
- Moderation needs enabled annotations, the deletion switch and UPDATE/DELETE share permissions. Own valid receipts continue to work when moderation is disabled.
- German/English translations and Activity/notification language selection are included.
- ZIP and tar staging share a runtime allowlist that includes app/dependency licenses and excludes source maps, development dependencies and test files.

## Local validation

Validation uses a fresh `npm ci`, pinned Vitest 4.1.11, and an isolated Docker instance of Nextcloud 33.0.9, PHP 8.4.26 and MariaDB 10.11. The initial PHP/browser validation ran sequentially because the Nextcloud test harness clears file-cache state. The complete PHP/database matrix now uses fresh, separate installations, independent of the interactive preview.

- 89 frontend regression tests pass, including public drawing-anchor replacement and mobile preview coordinates.
- All 12 PHP 8.2–8.5 × SQLite/MariaDB 10.11/PostgreSQL 17 combinations pass: 22 tests and 139 assertions each (264 executions / 1,668 assertions total).
- The full five-profile browser suite passes at root and under `/nextcloud`: 156 passed, four explicit iPhone element-fullscreen capability skips, no failures/flaky cases and no retries. See [the acceptance evidence](BROWSER-ACCEPTANCE.md#local-acceptance-evidence--10-october-2026). Fixtures exercise Unicode, whitespace and percent encoding.
- TypeScript, Stylelint, PHP syntax checks and production build pass.
- ESLint has no errors; existing JSDoc warnings remain. Webpack retains its bundle-size/performance warnings (approximately 440 KiB).
- Fresh app enablement succeeds without forcing compatibility; migrations and runtime package layout are checked.
- Replacing the previous runtime preserves root/reply data, share overrides and existing deletion receipts; deleting an existing root with its old receipt cascades with moderation disabled.

The browser suite covers the actual Files Viewer/sidebar, anonymous character-by-character names and Enter submission/deletion, password authentication/password changes, image drawing persistence/selection, accepted and deleted replies (including new replies after acceptance), Enter/Shift+Enter, internal/public video timestamps and toast positioning.

## Release gates

The checked-in NC33 PHP 8.2–8.5 × SQLite/MariaDB/PostgreSQL matrix (12 jobs) and five Playwright profiles at root/subpath (10 jobs) have passed locally. Require matching CI results for the release commit before release. See [browser acceptance](BROWSER-ACCEPTANCE.md) for automated coverage, local evidence, capability skips and manual device/accessibility gates. Later Nextcloud majors remain uncertified.

For upgrade validation on a disposable server, install the previous package, run `scripts/ci/check-upgrade.mjs seed`, replace it with the staged package and restart PHP, then run `scripts/ci/check-upgrade.mjs verify`. Provide `NC_BASE_URL`, `NC_USERNAME`, `NC_PASSWORD`, optionally `NC_MEDIA_FILE`, and the same `NC_UPGRADE_STATE` path for both runs. The helper checks existing root/reply data, per-share overrides and old deletion receipts, including cascaded self-deletion with moderation disabled. It must never target a production instance.

Public-share follow-up: drawings resolve the active media instead of an early avatar/button anchor; the drawer survives Viewer close/reopen and leaves the native mobile header controls reachable. See the additional anonymous regression evidence in [browser acceptance](BROWSER-ACCEPTANCE.md#public-share-regression-follow-up--10-october-2026).
