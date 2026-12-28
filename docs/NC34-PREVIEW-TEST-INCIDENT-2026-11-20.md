# NC34 preview test incident — 2026-11-20

During implementation of the comment email digest, focused PHPUnit tests were
incorrectly run against the persistent `ma-nc34-preview` instance. This violated
the requirement to preserve preview media, comments and settings.

## Cause and impact

The app's tests inherit Nextcloud's `Test\TestCase`. Its `tearDownAfterClass()`
unconditionally cleans the configured data directory, and after database tests
also deletes the `share`, `storages` and `filecache` tables' contents. This cleanup
was not checked before running the tests in the preview.

Consequently, existing NC34 preview files, public shares and file-ID mappings
were removed. The preview helper subsequently recreated its two standard demo
media files with new IDs. This is not a restoration of the original instance.
No PHPUnit tests were run against the NC33 or NC35 previews.

The remaining NC34 state was inspected: `ma_annotations` still contains 10 original
comments and `ma_media_statuses` contains two records. These retain the old file
IDs, whose mappings are missing. User accounts and saved app settings remain in
the database. Do not run orphan cleanup or assume that recreating files restores
the annotations' file/version associations.

## Preservation and recovery

Post-incident snapshots were saved locally (ignored by Git):

- `build/nc34-preview-after-test-incident.sql`
- `build/nc34-preview-after-test-incident-files.tar.gz`

These snapshots preserve the **remaining** data, not the deleted files or shares.
They contain private instance configuration and should not be published.

No database dumps or preview archives were found in the repository's existing
build artifacts. MariaDB binary logging is off. Unused Docker volumes were
examined with read-only mounts in a network-disabled helper container; they were
empty. No original file-ID mappings or shares were reconstructed. Restoring the
pre-incident state would require an external backup.

The user subsequently confirmed that this was a disposable local test instance,
declined restoration and explicitly requested a fresh NC34 installation. Only
`ma-nc34-preview` was reset and reinstalled. The isolated NC33–35 backend suites
and the additional live checks on the fresh NC34 instance are documented in
[the validation report](COMMENT-MAIL-DIGEST-VALIDATION-2026-11-20.md). No recovery
work remains requested.

## Prevention

`tests/bootstrap.php` now refuses PHPUnit execution unless
`MEDIAANNOTATIONS_TEST_ISOLATED=1` is explicitly set. Only the existing isolated
CI matrix runner and the isolated edge workflow set this flag. Never set it for a
persistent preview. The local preview documentation explicitly warns about
Nextcloud's destructive test cleanup. Local work uses `npm run test:local` and
short non-destructive checks; disposable local tests require explicit user
authorization.

Before the incident was identified, the focused backend selection passed 29
tests with 136 assertions. The native mail transport was mocked, so these tests
did not send external email. Those results establish digest behavior, but do not
establish preservation of the preview instance.
