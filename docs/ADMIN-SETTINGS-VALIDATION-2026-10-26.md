# Admin settings acceptance — 2026-10-26

Implemented and verified:

- Own **Media Annotations** admin section at `/settings/admin/mediaannotations`, registered through `IIconSection`, including the app icon. Other apps' “Additional settings” navigation stays unchanged.
- Public annotations default to enabled when the global setting is absent. The declarative UI, global config endpoint and per-token config service agree.
- An explicitly saved global disable and per-share overrides remain effective. Public comment deletion keeps its existing disabled default.

## Additional defect found and fixed

On NC33.0.9 the native declarative checkbox sent integer `0`/`1` to internal storage, which called `IAppConfig::setValueString()` with an integer and returned HTTP 500. Checkbox changes appeared locally but were not saved.

The form now implements the supported `IDeclarativeSettingsFormWithHandlers` interface, validates both known fields and normalizes values to strings `'0'`/`'1'`. Its form ID matches the ID sent by the core UI. Existing app-config keys are unchanged, so no preference migration is needed. Successful browser saves returned HTTP 200 on both server versions.

## Focused verification

- `npm run test:local`: frontend unit tests, both typechecks, lint/stylelint, tooling and PHP syntax; passed. No Docker/browser matrix is part of this command.
- Targeted PHPUnit: **7 tests, 49 assertions passed**, including missing defaults, saved global disable, per-share overrides and integer checkbox persistence for both settings.
- One temporary NC33.0.9 instance, then the same instance upgraded to NC34.0.4. On each version a single focused Chromium acceptance script checked:
  1. Admin navigation and checked default.
  2. Public config enabled without a saved opt-in.
  3. Public-share sidebar visible with that default.
  4. Disabling the admin setting persists through reload and is reflected in the API; re-enabling works.
  5. A share-specific disable overrides the enabled global default.
- Both server versions passed. Initial diagnostic attempts identified a test-fixture opt-in, Nextcloud's overlaying switch label, the real NC33 save error above, and admin cookies overriding the share owner's Basic auth in the test request. The acceptance script was corrected to exercise the visible switch and make the owner request separately.

No full matrix or repeated upgrade suite was run. The disposable test instance was removed after acceptance; existing previews and unrelated services were not changed.

Artifacts: `build/admin-settings-acceptance/nc33.json`, `nc34.json`, admin/public screenshots; `build/admin-settings-php.log`, `build/admin-settings-local.log`, `build/admin-settings-nc33.log`, `build/admin-settings-nc34.log`.

The focused browser script is `scripts/ci/check-admin-settings.mjs` and has a 90-second deadline. Run it only on a disposable, provisioned instance with the global defaults unset; it exercises and changes settings and a test share.
