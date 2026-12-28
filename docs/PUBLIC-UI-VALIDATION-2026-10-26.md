# Public overview and guest-name UI — 2026-10-26

Changes requested through browser comments were implemented and checked on the existing persistent NC35 preview. No disposable stack or full matrix was used.

## Position

The public single-file overview now registers a native Files action with `renderInline`. The annotation button/count appears in the existing file-actions column next to the row's menu. The separate Viewer overlay remains available. No additional core table column or manually inserted table cells are required. Views without an inline action use a bottom-corner fallback instead of fixed header coordinates.

Browser observation: exactly one native action, count 4, inside `td.files-list__row-actions`, with no body-level floating overlay. The button's vertical bounds were inside its file row. Clicking it opened the Viewer and annotations drawer.

## Missing name

The existing `aria-invalid` state now drives a red border and focus outline. The hint uses paired theme error/background text colors, remaining readable in NC35's dark theme. Core focus styling no longer hides the validation frame. Entering a valid name removes the hint and invalid state; the draft is preserved.

Browser observation: missing-name submission set `aria-invalid=true`, a two-pixel error outline and the accessible validation message. Typing a valid name cleared both the error and hint. The temporary draft was removed without publishing it; all four existing threads remained intact. The user's original browser tab was not edited.

## Checks and preview cache

- Short local check passed: 121 frontend tests, eight tooling tests, both typechecks, lint/stylelint and PHP syntax.
- Focused action/sidebar tests: 21 passed, including no floating duplicate and preservation of the Viewer overlay.
- Final SCSS passed Stylelint; production build passed.
- Existing `ma-nc35-preview` updated in place. Its volumes, comments and settings were retained.
- Same-version preview builds initially reused a cached bundle. The preview helper now increments Nextcloud's theming asset-cache key after deploying, without altering the release version or saved app choices.

Artifacts: `build/public-ui-local.log`, `build/public-ui-targeted.log`, `build/public-ui-build.log`, `build/public-ui-overview.png`, `build/public-ui-name-error.png`.

This is focused NC35 UI verification, not a new release compatibility certification.
