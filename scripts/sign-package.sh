#!/usr/bin/env bash
set -euo pipefail

# Signs the packaged app folder using a disposable Nextcloud container.
# Requirements:
# - docker
# - a Nextcloud app signing key + cert (see docs/RELEASE.md)
#
# Usage:
#   APP_NAME=mediaannotations \
#   APP_DIR=/absolute/path/to/build/sign/mediaannotations \
#   NC_VERSION=34 \
#   PRIVATE_KEY=/absolute/path/to/mediaannotations.key \
#   CERTIFICATE=/absolute/path/to/mediaannotations.crt \
#   ./scripts/sign-package.sh

APP_NAME="${APP_NAME:-mediaannotations}"
APP_DIR="${APP_DIR:-}"
NC_VERSION="${NC_VERSION:-34}"
export NC_VERSION
NEXTCLOUD_IMAGE="$(node scripts/ci/nextcloud-version.mjs image)"
node scripts/ci/check-release-evidence.mjs "${NC_RELEASE_EVIDENCE:-build/verified/verification.json}"
PRIVATE_KEY="${PRIVATE_KEY:-}"
CERTIFICATE="${CERTIFICATE:-}"

if [[ -z "${APP_DIR}" ]]; then
  echo "APP_DIR is required (path to the app folder to sign)"
  exit 2
fi
if [[ -z "${PRIVATE_KEY}" || -z "${CERTIFICATE}" ]]; then
  echo "PRIVATE_KEY and CERTIFICATE are required"
  exit 2
fi

if [[ ! -d "${APP_DIR}" ]]; then
  echo "APP_DIR does not exist: ${APP_DIR}"
  exit 2
fi
if [[ ! -f "${PRIVATE_KEY}" ]]; then
  echo "PRIVATE_KEY not found: ${PRIVATE_KEY}"
  exit 2
fi
if [[ ! -f "${CERTIFICATE}" ]]; then
  echo "CERTIFICATE not found: ${CERTIFICATE}"
  exit 2
fi

[[ "$APP_NAME" == mediaannotations ]] || { echo 'Only the verified mediaannotations runtime may be signed' >&2; exit 2; }
[[ "$(cd "$APP_DIR" && pwd -P)" == "$(cd build/sign/mediaannotations && pwd -P)" ]] || { echo 'APP_DIR must be the verified build/sign/mediaannotations stage' >&2; exit 2; }

echo "Signing ${APP_NAME} at ${APP_DIR} using Nextcloud ${NC_VERSION}"

docker run --rm \
  -v "${APP_DIR}:/app:rw" \
  -v "${PRIVATE_KEY}:/key.key:ro" \
  -v "${CERTIFICATE}:/cert.crt:ro" \
  "$NEXTCLOUD_IMAGE" \
  bash -lc 'cp -a /usr/src/nextcloud/. /var/www/html/ &&
    php occ maintenance:install --no-interaction --database sqlite \
      --admin-user signing --admin-pass Local-Signing-Only-2026 --data-dir /tmp/signing-data &&
    php occ integrity:sign-app --privateKey=/key.key --certificate=/cert.crt --path=/app'

echo "Done. Recreate the tarball from the signed app folder."
