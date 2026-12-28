# Files row summaries and quick thumbs

Internal media rows display all non-deleted comments (including replies and accepted comments) and the current media revision's review status. Photo rows also display the number of non-deleted root annotations consisting of 👍 or 👍🏻. This is a quick annotation, not a distinct approval status or a per-user toggle.

The composer action records 👍🏻 with the current video timestamp, or without a timestamp for images. It preserves an unfinished text/drawing draft and uses existing permissions, guest-name validation and revision checks.

Validation used the persistent `ma-nc35-preview` at localhost:18090. The video row displayed four comments and “In Prüfung”. Birdie.jpg received one temporary thumb through the browser; the row immediately displayed one comment and one thumb. The test annotation was subsequently soft-deleted through the normal UI. Existing media and comments were retained.

- `npm run test:local`: 124 tests in 23 files, typechecks, lint, styles, eight tooling checks and PHP syntax passed.
- Production build passed.
- Real NC35/MariaDB grouped-query check passed for replies, accepted/deleted annotations and separate revisions; its synthetic data was rolled back.
- Added regression tests for folder request batching, edit refresh, photo/video rendering, video timestamps and draft retention. Added the equivalent SQL regression to the integration suite; the full PHP/browser matrix was not run.

NC35 remains a local compatibility preview. Release compatibility remains NC33–34.
