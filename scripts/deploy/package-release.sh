#!/usr/bin/env bash
# Compatibility entry point; all runtime archives use the central release pipeline.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ "${APP_ID:-mediaannotations}" == mediaannotations ]] || { echo 'APP_ID must be mediaannotations' >&2; exit 2; }
if [[ "${RUN_BUILD:-1}" == 1 ]]; then npm run build; fi
npm run release:package
if [[ "${ZIP_NAME:-nextcloud-media-annotations.zip}" != nextcloud-media-annotations.zip ]]; then
  cp build/deploy/nextcloud-media-annotations.zip "build/deploy/$ZIP_NAME"
fi
