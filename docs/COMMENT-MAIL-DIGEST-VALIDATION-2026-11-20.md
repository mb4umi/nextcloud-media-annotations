# Comment digest validation — 2026-11-20

## Isolated backend suites

The complete PHP suite was run once per requested Nextcloud major with PHP
8.4.28 and MariaDB 10.11, using `scripts/ci/run-php-matrix.sh`. Each run used its
own temporary server, database, configuration and data directory. The test
bootstrap's isolated-instance guard was enabled only inside those test containers.

| Nextcloud | Tests | Assertions | Failures | Errors | Skipped |
| --- | ---: | ---: | ---: | ---: | ---: |
| 33.0.9 | 88 | 500 | 0 | 0 | 0 |
| 34.0.4 | 88 | 500 | 0 | 0 | 0 |
| 35.0.2 | 88 | 500 | 0 | 0 | 0 |

Total: **264 tests, 1,500 assertions**, including the digest, native mail template,
settings, Activity delivery and recipient-fallback coverage. PHPUnit's JUnit
reports include 17 `CommentMail*` cases per server; the related settings and
recipient tests are also part of the complete suite.

The NC35 runtime was selected through a run-specific `NC_TEST_VERSIONS_FILE` under
`build/`; the default CI matrix and compatibility declarations were not changed.
The isolated test projects were removed after completion. Before/after hashes
of the existing NC34 preview's file cache, storages, shares, annotation tables,
digest state and app settings matched across these three isolated runs.

Reports are under `build/acceptance/comment-mail-nc33-35-2026-11-20/`, with each
major's `results.json`, `php8.4-mysql.xml` and runtime log in `nc33/`, `nc34/` and
`nc35/`. These are local development results, not full release-matrix evidence.

## Fresh NC34 preview

After those suites passed, the user explicitly declined recovery of the old local
NC34 test instance and requested a fresh installation and tests against it.
Only `ma-nc34-preview` was reset with its local volumes, then installed with
`NC_VERSION=34 scripts/ci/start-preview.sh`. NC33 and NC35 previews were untouched.
The new NC34 instance runs Nextcloud 34.0.4 with the image's PHP 8.5.11 runtime.

Additional checks against the fresh preview passed:

- Chromium smoke test: opening the demo media file and the Annotations sidebar.
- Read-only browser check: enabled digest checkbox, 24-hour default and the
  `owner`/`reviewer` selection in the admin settings.
- Real authenticated OCS requests: share the demo image with two test accounts,
  create each account's first comment, a same-account follow-up, and an owner
  comment. All four comment requests succeeded.
- Read the actual database queue and native job list: exactly the two qualifying
  first comments were pending for the owner.
- Execute the queued digest with native Nextcloud messages/templates and a local
  replacement for `IMailer::send()`: one captured email to the owner account,
  correct author names, excerpts and file deep link; no owner comment,
  non-triggering follow-up or second-line content.
- Verify persisted `last_sent_at`, empty pending state and removal of the one-shot
  job. A second execution did not create another email.

No external email was sent. The live check did not load Nextcloud's PHPUnit
harness and performed no global test cleanup. The fresh preview remains available
at `http://localhost:18085`, with its demo media and the new test comments/accounts.

The additional results are `nc34-live-api.json`, `nc34-live-digest.json`, and
`nc34-browser/` under the same report directory. The admin screenshot is
`build/comment-mail-settings-nc34.png`.
