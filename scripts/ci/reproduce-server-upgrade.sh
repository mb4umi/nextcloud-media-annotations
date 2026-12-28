#!/usr/bin/env bash
# Exactly one NC33 -> NC34 reproduction; no app/browser/database matrix or retries.
set -euo pipefail
cd "$(dirname "$0")/../.."
export NC_VERSION=33
export COMPOSE_PROJECT_NAME="ma-test-loading-upgrade-$$"
export COMPOSE_FILE="$PWD/docker-compose.ci.yml"
export NC_HTTP_PORT=18087 NC_BASE_URL=http://127.0.0.1:18087
export NC_WAIT_TIMEOUT_MS=120000
export NC_USERNAME=e2e1 NC_PASSWORD=e2e1-pass-2026 NC_TEST_PROVISIONED=1
export NC_MEDIA_FILE='Über 100% Bild.png'
export NC_UPGRADE_OUTPUT="$PWD/build/upgrade-repro-2026-10-26"
export NC_UPGRADE_STATE="$NC_UPGRADE_OUTPUT/state.json"
export NEXTCLOUD_IMAGE="$(node scripts/ci/nextcloud-version.mjs image)"
mkdir -p "$NC_UPGRADE_OUTPUT"
cleanup() {
 docker compose logs --no-color > "$NC_UPGRADE_OUTPUT/compose.log" 2>&1 || true
 docker compose exec -T nextcloud cat data/nextcloud.log > "$NC_UPGRADE_OUTPUT/nextcloud.log" 2>&1 || true
 docker compose down -v
}
trap cleanup EXIT
# The two pinned server images must already be available: no surprise downloads.
docker image inspect nextcloud:33.0.9-apache nextcloud:34.0.4-apache >/dev/null
node scripts/stage-package.mjs build/sign/mediaannotations
bash scripts/ci/setup-test-server.sh
docker compose exec -T -u www-data nextcloud php occ status --output=json > "$NC_UPGRADE_OUTPUT/nc33.json"
node scripts/ci/check-upgrade.mjs seed
node scripts/ci/check-server-upgrade-ui.mjs before
export NC_VERSION=34
export NEXTCLOUD_IMAGE="$(node scripts/ci/nextcloud-version.mjs image)"
docker compose up -d nextcloud
node scripts/ci/wait-nextcloud.mjs
docker compose exec -T -u www-data nextcloud php occ upgrade --no-interaction
docker compose exec -T nextcloud apachectl graceful
node scripts/ci/wait-nextcloud.mjs
docker compose exec -T -u www-data nextcloud php occ status --output=json > "$NC_UPGRADE_OUTPUT/nc34.json"
node scripts/ci/check-server-upgrade-ui.mjs after
node scripts/ci/check-upgrade.mjs verify
echo 'One NC33 -> NC34 reproduction completed: loading loop not reproduced.'
