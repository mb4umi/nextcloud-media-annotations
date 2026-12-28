# Release preparation and publication

This is the source of truth for local and CI release commands. Packaging never publishes a release.

## Reproduce the final source state

2026-12-28T18:32:01+01:00 — Pin browser jobs to Ubuntu 24.04. In [CI run 52345496753](https://github.com/mb4umi/nextcloud-media-annotations/actions/runs/52345496753) for 0.9.14 at `c04d669`, Chromium installation stopped before the browser tests on Ubuntu 26.04 at 2026-12-28 17:17:37 +00:00 (NC33) and 17:17:39 +00:00 (NC34).

1. Use the exact Node version in `.nvmrc` (currently 24.19.0): `nvm install && nvm use`.
2. Keep `appinfo/info.xml`, `package.json` and both root versions in `package-lock.json` identical. Update `CHANGELOG.md`.
3. Run `npm ci`. The selected profile in step 4 includes frontend tests, both TypeScript checks, zero-warning ESLint, Stylelint, production build and deterministic packaging. For packaging-only diagnostics, use `npm run release:check`.
4. Run `npm run test:light` for patch releases. Before x.x.0, or when explicitly requested, run `npm run test:full` instead. For 0.9.4, run the one-time `npm run test:compatibility`, including both server majors/paths and app/server upgrade preservation. These commands include runtime verification; avoid immediately repeating `release:check` unless sources changed.
5. Commit the complete source state, including UI changes, and push that commit. Require the **Light** completion check from **CI** on that exact SHA. Dispatch CI with `profile=full` before x.x.0, `profile=compatibility` for 0.9.4, or `profile=light` for other patches. Download `verification-evidence` from that successful run. Missing selected phases fail the completion check; Full jobs are never implicit PR requirements.
6. Download `release-runtime` from the successful CI run. Its `build/acceptance/release.json` records the source commit, Node version, source cleanliness and package hashes. Local checks on a dirty tree are development evidence, not final release evidence.

Both archives contain the same runtime files, produced by `scripts/stage-package.mjs` and `scripts/package-release.py`:

- `build/mediaannotations.tar.gz`: App Store package.
- `build/deploy/nextcloud-media-annotations.zip`: manual-install package.

Developer documentation and Sass sources remain in the source repository. The runtime package retains the README, changelog, app license and third-party license notices; packaged README links to omitted files point to the corresponding source commit. Production CSS is compressed without inline source maps; development keeps its source maps.

Archive paths, permissions, owners and timestamps are normalized. `SOURCE_DATE_EPOCH` defaults to the source commit time. Packaging the same staged content twice must produce the same tarball hash. `make package` builds and packages; `scripts/deploy/package-release.sh` delegates to the same implementation.

## Warning policy

TypeScript is authoritative for internal parameter names and types, so ESLint does not require repetitive `@param` declarations/descriptions. It still checks actual documented parameter names and useful function summaries. `--max-warnings=0` prevents new unreviewed lint warnings.

The Files/DAV SDK and public Viewer integration share one bundle. Enforced project budgets are **480 KiB raw** per asset/entry and **144 KiB gzip** for the app bundle. Exceeding either fails release preparation. These are internal performance budgets, separate from the App Store's [20 MB archive limit](https://nextcloudappstore.readthedocs.io/en/stable/api/restapi.html). The SAX parser used by the SDK's SVG validation does not need its optional Node stream adapter, so Webpack excludes that polyfill. No blanket disabling of performance hints is used. The upstream ESLint 8 Node deprecation message is toolchain output, separate from ESLint findings; upgrading the Nextcloud ESLint preset can address it later.

Physical iOS/Android keyboards, OS-native fullscreen, released Safari/Edge and screen-reader/theme checks remain manual gates; browser emulation is not a replacement. See [BROWSER-ACCEPTANCE.md](BROWSER-ACCEPTANCE.md).

## Certificate and registration (one time)

Create a private RSA-4096 key and CSR with CN `mediaannotations`, and submit the CSR with the public repository link to [nextcloud/app-certificate-requests](https://github.com/nextcloud/app-certificate-requests). Keep the private key out of source and artifacts. Store the issued certificate and key under `~/.nextcloud/certificates/`.

Register the app at [apps.nextcloud.com](https://apps.nextcloud.com) using the issued certificate and proof of private-key ownership:

```sh
printf %s mediaannotations | openssl dgst -sha512 \
  -sign "$HOME/.nextcloud/certificates/mediaannotations.key" | openssl base64 -A
```

## Sign the verified runtime

Stage/build before signing. Signing creates `appinfo/signature.json` inside the app directory:

```sh
NC_RELEASE_EVIDENCE="$PWD/build/verified/verification.json" \
APP_DIR="$PWD/build/sign/mediaannotations" \
PRIVATE_KEY="$HOME/.nextcloud/certificates/mediaannotations.key" \
CERTIFICATE="$HOME/.nextcloud/certificates/mediaannotations.crt" \
bash scripts/sign-package.sh
npm run release:archive
openssl dgst -sha512 -sign "$HOME/.nextcloud/certificates/mediaannotations.key" \
  build/mediaannotations.tar.gz | openssl base64 -A > build/mediaannotations.tar.gz.sig
```

Do not restage after signing: staging deliberately excludes old signatures. `release:archive` archives the signed stage without modifying it. Verify the signed package installs without integrity errors on disposable Nextcloud 33 and 34 instances.

Alternatively, dispatch **Prepare signed release** on the verified commit, supplying `verification_run_id` from successful CI, with repository secrets `APP_PRIVATE_KEY` and `APP_PUBLIC_CERTIFICATE`. It checks the run workflow, commit and conclusion, then repeats package checks and compares rebuilt unsigned ZIP/tar hashes with verification evidence before accessing signing secrets. x.x.0 requires Full; 0.9.4 requires Compatibility or Full. It returns signed artifacts, checksums and the verification record. It never creates a public release or contacts the App Store. The standard CI requires no signing secrets.

## Publish separately

Create a matching Git tag and host the verified signed `tar.gz` as a release asset. Submit its public HTTPS **download URL** and the contents of `mediaannotations.tar.gz.sig` to the Store release form/API. The Store downloads the archive and verifies the detached archive signature. This signature is separate from `appinfo/signature.json`; `signed-info.xml` is not part of this workflow.

Descriptions, compatibility, screenshots and changelog are read from the packaged metadata. Consult [APPSTORE.md](APPSTORE.md) and the [official App Developer Guide](https://nextcloudappstore.readthedocs.io/en/stable/developer.html). Finally test installation and upgrade through the Store. Package metadata declares Nextcloud 33–35 compatibility; the [full local matrix](FULL-VALIDATION-2026-11-16.md) still records ten unresolved NC35 WebKit Viewer-opening failures. Do not describe that result as full NC35 browser certification.

## GitHub checks and branch protection

Normal CI runs on default-branch pushes and PRs; branch pushes do not create duplicate PR runs. Concurrency cancels superseded runs. Runtime, backend and browser jobs share one package. The stable completion check is `Light`. Configure that check as required when repository protection is available; the current private repository plan returns HTTP 403 for branch protection and rulesets. Until upgraded, merge enforcement is procedural, while signed-release preparation still enforces evidence. The optional master workflow is explicit dispatch only.
