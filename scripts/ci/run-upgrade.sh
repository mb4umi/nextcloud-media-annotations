#!/usr/bin/env bash
set -euo pipefail
mode="${1:-app}"
[[ "$mode" == app || "$mode" == server ]] || exit 2
export NC_VERSION="${NC_VERSION:-34}"
[[ "$mode" != server ]] || export NC_VERSION="${NC_UPGRADE_FROM:-33}"
export COMPOSE_PROJECT_NAME="ma-test-upgrade-$mode-$NC_VERSION-$$"
export COMPOSE_FILE="$PWD/docker-compose.ci.yml"
export NC_HTTP_PORT="${NC_HTTP_PORT:-18087}"
export NC_BASE_URL="http://127.0.0.1:$NC_HTTP_PORT"
export NEXTCLOUD_IMAGE="$(node scripts/ci/nextcloud-version.mjs image)"
export NC_USERNAME=e2e1 NC_PASSWORD=e2e1-pass-2026
export NC_MEDIA_FILE='Über 100% Bild.png'
output="${NC_UPGRADE_OUTPUT:-$PWD/build/acceptance/upgrade-$mode-nc$NC_VERSION}"
mkdir -p "$output"
export NC_UPGRADE_STATE="$output/state.json"
cleanup() {
 docker compose logs --no-color > "$output/compose.log" 2>&1 || true
 docker compose down -v
}
trap cleanup EXIT
if [[ "$mode" == app ]]; then
 rm -rf build/previous
 mkdir -p build/previous/mediaannotations
 # This runtime fixture preserves the unpublished 0.9.1 source as reviewed before 0.9.2.
 node --input-type=module -e 'import {readFileSync} from "node:fs"; import {createHash} from "node:crypto"; const m=JSON.parse(readFileSync("tests/fixtures/manifest.json")); if(createHash("sha256").update(readFileSync("tests/fixtures/mediaannotations-0.9.1.tar.gz")).digest("hex") !== m.sha256) throw new Error("Changed baseline fixture");'
 tar -xzf tests/fixtures/mediaannotations-0.9.1.tar.gz -C build/previous
 export NC_RUNTIME_STAGE=build/previous/mediaannotations NC_ALLOW_OLD_RUNTIME=1
fi
bash scripts/ci/setup-test-server.sh
docker compose exec -T -u www-data nextcloud php occ config:app:get mediaannotations installed_version > "$output/previous-version.txt"
if [[ "$mode" == app ]]; then [[ "$(cat "$output/previous-version.txt")" == 0.9.1 ]]; fi
node scripts/ci/check-upgrade.mjs seed
if [[ "$mode" == app ]]; then
 docker compose exec -T nextcloud sh -c 'rm -rf custom_apps/mediaannotations; cp -a /app-src/build/sign/mediaannotations custom_apps/; chown -R www-data:www-data custom_apps/mediaannotations'
else
 export NC_VERSION="${NC_UPGRADE_TO:-34}"
 export NEXTCLOUD_IMAGE="$(node scripts/ci/nextcloud-version.mjs image)"
 docker compose pull nextcloud
 docker compose up -d nextcloud
fi
if [[ "$mode" == server ]]; then node scripts/ci/wait-nextcloud.mjs; fi
docker compose exec -T -u www-data nextcloud php occ upgrade --no-interaction
docker compose exec -T nextcloud apachectl graceful
node scripts/ci/wait-nextcloud.mjs
node scripts/ci/check-upgrade.mjs verify
docker compose exec -T -u www-data nextcloud php occ status --output=json > "$output/server.json"
if [[ "${NC_TEST_PROFILE:-}" == full && "$mode" == app && "$NC_VERSION" == 33 ]]; then
 # Preserve the earlier migration-chain regression as a separate fresh installation.
 docker compose down -v
 rm -rf build/legacy
 mkdir -p build/legacy/mediaannotations
 git archive 7158bd4e05a037591920bce348c82525810266ec | tar -x -C build/legacy/mediaannotations
 export NC_RUNTIME_STAGE=build/legacy/mediaannotations NC_ALLOW_OLD_RUNTIME=0
 bash scripts/ci/setup-test-server.sh
 NC_UPGRADE_LEGACY=1 node scripts/ci/check-upgrade.mjs seed
 docker compose exec -T nextcloud sh -c 'rm -rf custom_apps/mediaannotations; cp -a /app-src/build/sign/mediaannotations custom_apps/; chown -R www-data:www-data custom_apps/mediaannotations'
 docker compose exec -T -u www-data nextcloud php occ upgrade --no-interaction
 docker compose exec -T nextcloud apachectl graceful
 NC_UPGRADE_LEGACY=1 node scripts/ci/check-upgrade.mjs verify
fi
