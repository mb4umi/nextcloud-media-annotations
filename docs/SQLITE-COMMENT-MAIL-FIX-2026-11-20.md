# SQLite comment digest fix — 2026-11-20

The production feedback reported that the complete NC34 PHP suite failed on
SQLite with 11 errors and two failures, while MySQL/PostgreSQL passed. This was
reproduced locally against the unchanged `a920233` code using the existing
isolated backend runner with PHP 8.4.28:

```sh
NC_VERSION=34 NC_MATRIX_PHP_VERSIONS=8.4 NC_MATRIX_DATABASES=sqlite \
  bash scripts/ci/run-php-matrix.sh
```

The exact error was `Operation 'FOR UPDATE' is not supported by platform`, raised
from `CommentMailStateMapper::withState()`. The two assertion failures were
consequences of the scheduler catching that exception and failing to queue work.

## Correction

MySQL/PostgreSQL continue to select the state row with `FOR UPDATE`. On SQLite,
the mapper performs a no-op update of the matching row immediately after beginning
the transaction, then reads it without `FOR UPDATE`. The initial write reserves
SQLite's single-writer transaction before the callback observes state. Simply
omitting the unsupported clause would start with a read transaction and allow
another writer to enter before the callback saves its changes; see
[SQLite's transaction documentation](https://www.sqlite.org/lang_transaction.html).

The new mapper integration tests exercise persisted pending IDs and counters,
callback rollback and lock release, nested recipient transfers, and a second
SQLite PDO connection attempting an update while the callback holds the state.
The second connection must receive `SQLITE_BUSY` before the callback changes
anything. The test uses the configured database name, data directory and prefix.

No migration, schema change or app-version bump is needed. Only
`lib/Db/CommentMailStateMapper.php` changes at runtime.

## Local validation

The complete NC34 PHP suite passes on all three databases with PHP 8.4.28:

| Database | Tests | Assertions | Errors / failures / skipped |
| --- | ---: | ---: | --- |
| SQLite | 92 | 516 | 0 / 0 / 0 |
| MariaDB 10.11 | 92 | 514 | 0 / 0 / 0 |
| PostgreSQL 17 | 92 | 514 | 0 / 0 / 0 |

`npm run test:local` also passed: 142 frontend tests, both typechecks, ESLint,
Stylelint, 14 tooling tests and tracked PHP syntax checks. The new integration
file was syntax-checked separately.

Reports are under `build/acceptance/comment-mail-sqlite-fix-2026-11-20/`:
`before/` captures the original failure, `regression-before/` captures the new
mapper cases failing before the fix, `after/` includes passing MySQL/PostgreSQL,
and `sqlite-final/` contains the final passing SQLite run. These tests use isolated
instances; they do not execute Nextcloud's destructive PHPUnit cleanup against
the deployed server or persistent local previews.
