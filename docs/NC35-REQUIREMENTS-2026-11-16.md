# Nextcloud 35 requirements review — 2026-11-16

No additional mandatory application-code adaptation was found after checking the official NC35 migration notes against this app. The compatibility range is NC33–NC35; the automated CI matrix remains NC33/NC34.

## Application API changes

The [official NC35 critical changes](https://docs.nextcloud.com/server/stable/developer_manual/release_notes/critical_changes.html) were checked against `src`, `lib`, app metadata and dependency manifests:

| NC35 change | App finding |
|---|---|
| Symfony Console 7 requires an integer command result | `CleanupOrphanedAnnotations::execute()` already declares `: int`. The new attribute command API is optional. |
| DBAL schema wrappers and public type APIs | Migrations already use `OCP\DB\ISchemaWrapper` and `OCP\DB\Types`. No Doctrine-typed migration signatures, `lookupName`, column `setOptions` or column `setType` calls were found. |
| Removal of legacy frontend aliases/libraries | No removed `oc_*` alias, `OCDialogs`, global underscore, ClipboardJS, `dav` or `moment` usage in app source. Integration uses bundled Nextcloud SDKs. |
| phpseclib 3, removed Remote/Calendar/Preview/hook APIs, federation signing | No affected dependency, provider or API usage found. |

The review found no reason to replace working APIs with a speculative compatibility shim. Registration tests use the real SDK and the production webpack configuration.

## Runtime requirements

NC35 requires PHP **8.3–8.5**. The app keeps its PHP 8.2 minimum because NC33/NC34 remain supported; Nextcloud itself enforces the higher server minimum on NC35. The local NC35 matrix exercised all nine combinations of PHP 8.3/8.4/8.5 with SQLite, MariaDB 10.11 and PostgreSQL 17. [Official system requirements](https://docs.nextcloud.com/server/stable/admin_manual/installation/system_requirements.html).

NC35 also drops MariaDB 10.6/MySQL 8.0 and raises operating-system minimums. These are server deployment requirements rather than app package changes. The existing test database versions meet the relevant requirements. No SQL MD5 dependency was found in the app. [Official upgrade notes](https://docs.nextcloud.com/server/stable/admin_manual/release_notes/upgrade_to_35.html).

## Validation limits

The [full local matrix](FULL-VALIDATION-2026-11-16.md) passed all 33 PHP/database combinations and six upgrade paths. Ten NC35 WebKit cases failed before the annotation flow because Viewer did not open after a valid file deep link. Those failures remain open; checking migration requirements does not resolve them or constitute complete browser certification.

The [Viewer follow-up](NC35-VIEWER-FOLLOWUP-2026-11-16.md) separates live checks, app-bootstrap regressions and an experimental upstream Core scheduling patch. The Core proposal is diagnostic material and is not injected into the app or installed Nextcloud previews.

## Version 0.9.12 preparation

The complete local Light profile passed with version 0.9.12: 141 unit tests, 14 tooling tests, both typechecks, lint/style checks, PHP syntax, production build, reproducible packaging, both NC33/NC34 PHP 8.4/MariaDB backend runs and 20 Chromium smoke cases. See the local [Light evidence](../build/acceptance/light/all/evidence.json) and [console log](../build/acceptance/nc35-viewer-fix-2026-11-16/release-0.9.12-light.log). Temporary Light stacks were removed by their runners.

The app bundle is byte-identical to the tested reduced bundle: SHA-256 `6bb2565a7fd1154e7b19874fefc48b6b761c505a39294b41b6ba44a2de28538d`, 137,883 gzip bytes. Local pre-commit evidence is explicitly dirty-tree development evidence. The GitHub Light completion check must separately validate the pushed commit before signing or publication.
