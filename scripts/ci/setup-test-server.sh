#!/usr/bin/env bash
# Caller owns a disposable Compose project. Never use an interactive preview.
set -euo pipefail
[[ "${COMPOSE_PROJECT_NAME:-}" == ma-test-* ]] || { echo 'Requires an isolated ma-test-* project' >&2; exit 2; }
export COMPOSE_FILE="$PWD/docker-compose.ci.yml"
export NEXTCLOUD_IMAGE="$(node scripts/ci/nextcloud-version.mjs image)"
export NC_BASE_URL="http://127.0.0.1:${NC_HTTP_PORT:-18086}"
export NC_HTTP_PORT="${NC_HTTP_PORT:-18086}"
docker image inspect "$NEXTCLOUD_IMAGE" >/dev/null 2>&1 || docker pull "$NEXTCLOUD_IMAGE"
docker compose up -d
node scripts/ci/wait-nextcloud.mjs
stage="${NC_RUNTIME_STAGE:-build/sign/mediaannotations}"
[[ "$stage" == build/*/mediaannotations ]] || { echo 'Runtime stage must be build/.../mediaannotations' >&2; exit 2; }
docker compose exec -T -e NC_RUNTIME_STAGE="$stage" nextcloud sh -c 'mkdir -p custom_apps/mediaannotations; cp -a "/app-src/$NC_RUNTIME_STAGE/." custom_apps/mediaannotations/; chown -R www-data:www-data custom_apps/mediaannotations'
if [[ "${NC_ALLOW_OLD_RUNTIME:-0}" == 1 ]]; then
 docker compose exec -T -u www-data nextcloud php occ app:enable --force mediaannotations
else
 docker compose exec -T -u www-data nextcloud php occ app:enable mediaannotations
fi
docker compose exec -T -u www-data nextcloud php occ app:disable firstrunwizard
docker compose exec -T -u www-data nextcloud php occ config:system:set trusted_domains 1 --value=127.0.0.1
docker compose exec -T -u www-data nextcloud php occ config:system:set ratelimit.protection.enabled --type=boolean --value=false
docker compose exec -T -u www-data nextcloud php occ config:system:set appstoreenabled --type=boolean --value=false
docker compose exec -T -u www-data nextcloud php occ config:app:set mediaannotations enable_public_share_annotations --value=1
docker compose exec -T -u www-data nextcloud php occ config:app:set mediaannotations public_share_allow_deletions --value=1
NC_TEST_LANGUAGE=en bash scripts/ci/provision-users.sh e2e1:e2e1-pass-2026 e2e2:e2e2-pass-2026
for user in e2e1 e2e2; do
 NC_USERNAME="$user" NC_PASSWORD="$user-pass-2026" NC_MEDIA_FILE='Über 100% Bild.png' node scripts/ci/upload-fixture.mjs
 NC_USERNAME="$user" NC_PASSWORD="$user-pass-2026" NC_MEDIA_FILE=Nextcloud.mp4 NC_FIXTURE_BASE64_PATH=e2e/fixtures/nextcloud.mp4.base64 node scripts/ci/upload-fixture.mjs
done
docker compose exec -T nextcloud apachectl graceful
