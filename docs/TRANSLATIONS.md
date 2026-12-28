# Translations / localization

This app uses `@nextcloud/l10n` in the frontend and Nextcloud’s `IL10N` in PHP.

The most reliable way to generate/update translation templates is to run the tooling from a Nextcloud server checkout (matching the target branch), with this app placed in `apps/mediaannotations`.

## Generate translation template (`.pot`)

From the Nextcloud server root:

```bash
./translationtool.phar create-pot-files
```

This should generate/update:

- `apps/mediaannotations/translationfiles/templates/mediaannotations.pot` (or similar location depending on server version)

## Update language files

From the Nextcloud server root:

```bash
./translationtool.phar convert-po-files
```

Then commit the produced language assets into the app (paths vary by Nextcloud version).

## Notes

- Keep translation updates tied to user-visible string changes.
- Prefer stable keys/strings; avoid unnecessary churn in translatable copy.

