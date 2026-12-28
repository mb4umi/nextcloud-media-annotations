# Comment email digests

Implemented from `Comment-Mail-Digest-Spec` (2026-11-20).

An authenticated, internal comment qualifies when its author has never commented
on the file before, or their preceding internal comment is at least 24 hours old.
History spans file versions and includes soft-deleted comments. Comments by the
file owner or selected recipient never trigger a digest. Public/token comments,
including authenticated replies inheriting a public thread's token, are excluded.

## Configuration

Administration → Media Annotations exposes these appconfig settings:

| Key | Default | Allowed values |
| --- | --- | --- |
| `comment_mail_enabled` | `1` | `1`, `0` |
| `comment_mail_cooldown_hours` | `24` | Whole hours, 1–168 |
| `comment_mail_recipient` | `owner` | `owner`, `reviewer` |

`owner` uses Nextcloud's file owner, as specified by `getFileOwnerUid()`; it does
not separately track which account originally uploaded a shared file. `reviewer`
uses the existing assigned-editor resolver and falls back to the file owner when
the assigned account disappears or loses read access. Pending digests follow
changes to the recipient setting or assignment; the destination recipient's
existing cooldown still applies.

The existing personal **Media Annotations → email** preference in Nextcloud
Activity is respected, together with Activity's instance-wide `enable_email` and
administrator `notify_email_mediaannotations` default. Turning email off while a
digest is pending discards it at execution time. Disabling digests also discards
pending work when its job runs. Existing in-app notifications are preserved.

## Queue and delivery

- `AnnotationService::create()` calls the scheduler after successful insertion.
  Scheduler errors are logged and do not fail or roll back comment creation.
- `ma_comment_mail_state` has the specified composite primary key and counters,
  plus `pending_ids` for exact batch membership and `attempts` for bounded retries.
  Only qualifying trigger comments are collected, matching the spec's scheduler
  flow. Ordinary follow-up comments within the author's 24-hour window are not
  added to a digest.
- The first job is scheduled at least five minutes later. Further qualifying
  comments are batched until the per-file, per-recipient cooldown expires. The
  cooldown starts after a successful send, including when the first worker is late.
- A queued `CommentMailJob` reschedules with Nextcloud's `IJobList::scheduleAfter`;
  there is no polling loop and no need to register a global recurring job.
- A transaction and row lock serialize updates and delivery for each
  `(file_id, recipient_uid)` on MySQL/PostgreSQL. SQLite uses a no-op update to
  reserve its database write transaction before reading, since it does not
  support `FOR UPDATE`. This prevents simultaneous workers from sending the
  same batch or losing newly queued comments. Delivery holds the lock until
  the send result is saved, so a concurrent scheduler for the same pair may wait
  for the configured mail transport timeout.
- Delivery rechecks account existence, enabled status, email validity, preferences
  and file read access. Deleted/public comments are excluded again before rendering.
  Skipped batches clear their pending data, and the one-shot job removes itself.
- Transport errors (including a nonempty failed-recipient result) are logged.
  Pending comments survive for retry after five minutes, up to **three total
  attempts**; the third failure discards the batch without advancing `last_sent_at`.
- Email uses the core `OCP\Mail\IMailer` and native `IEMailTemplate`, with the
  recipient account's address, language and timezone. A separate Nextcloud **Mail**
  app is not required: it is a mailbox client, not the core outgoing transport.
  The instance's outgoing mail configuration and working background jobs are needed.
- New-comment Activity events are still published, with mail disabled for that
  event, so Activity does not independently queue a second comment email. Other
  Activity events keep their existing delivery behavior. Nextcloud's own generic
  notification-summary emails remain governed by Nextcloud's notification settings.

The native HTML/plain-text template includes the count, file name, author and
timestamp, a version identifier where available, and the first line of each
comment limited to 120 Unicode characters. User content is escaped by the native
template. The review button uses the existing Files deep-link pattern
`/f/<id>?opendetails=true`. German and English mail strings are included.

## Validation

Use `npm run test:local` for the repository's local checks. Focused PHPUnit coverage
is in `CommentMailDigestTest`, `CommentMailTemplateTest`, `CommentMailSettingsTest`,
`AdminDeclarativeSettingsTest`, `MediaAnnotationsActivityServiceTest` and
`NotificationRecipientResolverTest`.

The digest tests use a migrated database, a controllable clock and a mocked mail
transport: no email is sent externally. The template test renders the real
Nextcloud template and checks localization, escaping, excerpts and deep links.
**Run PHPUnit only in an explicitly authorized isolated instance or CI.**
Nextcloud's `Test\TestCase` clears shares, storages, filecache and data files;
`tests/bootstrap.php` refuses execution without `MEDIAANNOTATIONS_TEST_ISOLATED=1`.
Never set that flag for a persistent preview. The isolated CI runners set it.
For interactive validation, update the existing preview with
`NC_VERSION=34 scripts/ci/start-preview.sh`; preserve its volumes and saved settings.

See [NC33–35 validation and the fresh NC34 live checks](COMMENT-MAIL-DIGEST-VALIDATION-2026-11-20.md)
for the completed 2026-11-20 test run.
