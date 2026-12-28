# Bundle and package reduction — 2026-11-15

Base: `a4af240`. Measurements use Node 24.19.0, the production build and the same installed dependencies before and after. Gzip JavaScript size uses Node's default gzip options, matching `release:check`.

| Artifact | Before (bytes) | After (bytes) | Reduction |
|---|---:|---:|---:|
| Production JavaScript | 536,761 | 439,571 | 18.1% |
| JavaScript gzip | 160,434 | 137,883 | 14.1% |
| App Store tar.gz | 258,470 | 183,051 | 29.2% |
| Manual-install ZIP | 296,714 | 208,233 | 29.8% |

These were internal performance budgets, not an approaching App Store upload limit. The [official Store REST API documentation](https://nextcloudappstore.readthedocs.io/en/stable/api/restapi.html) allows a 20 MB tar.gz and requires info.xml below 512 Kb. Internal bundle budgets are now tightened from 528 to 480 KiB raw and from 160 to 144 KiB gzip.

## Implemented changes

- Disable CSS/Sass source maps in production and explicitly emit compressed Sass output. The previous CSS-loader module embedded a 48,942-byte map, including the original SCSS, inside JavaScript even though separate map files were excluded from packaging. Development source maps remain available.
- Exclude the optional Node `stream` adapter. The only consumer was `sax`, reached through `@nextcloud/files → is-svg → @file-type/xml`. SVG validation uses the normal SAX parser, not SAXStream. `test/tooling/bundle.test.mjs` compiles the real Files sidebar SDK with the app configuration and verifies valid SVG registration, rejection of malformed SVG/HTML/text and absence of stream-browserify.
- Remove obsolete status-card CSS for elements no longer emitted by the sidebar. Current status selectors, indicator colors and reduced-motion behavior remain in place.
- Package runtime files without developer docs or Sass sources. Preserve app and third-party license notices, README and changelog. Packaged README links to omitted files point to the packaged source commit.
- Apply ZIP compression level 9 explicitly when writing ZipInfo entries; previously those entries used the default despite the archive's level setting.

## Further opportunities

The full `webdav` client remains a substantial dependency. Only one `stat` call and Node conversion are used by `newSidebarApi.ts`, but the client is distributed as a prebundled browser module containing upload, stream, authentication, directory and glob operations. Replacing it with a narrowly scoped PROPFIND implementation could reduce size further. That requires testing real Files Node objects, permission and property handling, encoded filenames, webroots, error responses and NC33–35 integration. It is a separate change rather than a safe dead-code deletion.

Vue is absent from the current production bundle. Removing Vue development dependencies would not reduce the delivered app. Minor duplicate versions of paths/sharing are lower-value candidates. Unused TypeScript exports are already removable by tree shaking. Keep the NC33 `currentNode` fallback, migration history and archived legacy reviews: they still support active compatibility and data-preservation paths.

## Verification

- `npm run test:local`: 138 unit tests, both typechecks, zero-warning ESLint, Stylelint, nine tooling tests and PHP syntax for 57 files passed. The new real-SDK integration test takes about one second.
- Production build passed the tighter raw budget; gzip is below 144 KiB. Tar and ZIP contain identical 52 runtime files, app/third-party licenses, no docs/Sass/maps, and working packaged README links. Repeated tar packaging produced the same SHA-256.
- NC35.0.2 persistent preview: Viewer/sidebar opening, public guest comments/deletion, saved drawings after reopening, folder-to-file navigation and authenticated approval/public approval visibility passed in Chromium with zero retries. The initial approval selection failed during setup because it hardcoded absent `Nextcloud.mp4`; the test now accepts `NC_VIDEO_FILE`, and passed against a separate video fixture.
- NC34.0.4 preview's original demo account uses German, causing English-only folder and close-sidebar locators to fail. Its initial approval selection also lacked the hardcoded video fixture. Its saved language and existing media were preserved; all five selections passed in 19.9 seconds with a separate English test account and dedicated image/video fixtures, with zero retries.

All browser work reuses the persistent NC34/NC35 Compose projects. No disposable stack, full matrix, release publication or remote push was performed.

Follow-up: the explicitly authorized [full NC33–NC35 matrix](FULL-VALIDATION-2026-11-16.md) records the subsequent backend, browser and upgrade results, including the remaining NC35 WebKit findings. The gzip figures above use the pinned Node 24.19.0 runtime; earlier diagnostic measurements with the host's Node 26 produced slightly different compressed sizes.
