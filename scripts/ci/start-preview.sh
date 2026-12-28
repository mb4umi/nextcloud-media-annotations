#!/usr/bin/env bash
# Start/update an isolated local preview. Its volume persists until down -v.
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$repo"
export NC_VERSION="${NC_VERSION:-34}"
export NEXTCLOUD_IMAGE="$(node scripts/ci/nextcloud-version.mjs image --preview)"
export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-ma-nc${NC_VERSION}-preview}"
export COMPOSE_FILE="$repo/docker-compose.ci.yml"
# A retained preview may need its original anonymous database volume reattached.
preview_override="$repo/.nextcloud/$COMPOSE_PROJECT_NAME.yml"
if [[ -f "$preview_override" ]]; then export COMPOSE_FILE="$COMPOSE_FILE:$preview_override"; fi
export NC_HTTP_PORT="${NC_HTTP_PORT:-$(node scripts/ci/nextcloud-version.mjs previewPort --preview)}"
export NC_BASE_URL="${NC_BASE_URL:-http://localhost:$NC_HTTP_PORT}"
preview_user="${NC_PREVIEW_USER:-demo}"
preview_password="${NC_PREVIEW_PASSWORD:-Demo-NC${NC_VERSION}-2026}"
if [[ "${RUN_BUILD:-0}" = 1 ]]; then npm run build; fi
node scripts/stage-package.mjs build/sign/mediaannotations
docker image inspect "$NEXTCLOUD_IMAGE" >/dev/null 2>&1 || docker pull "$NEXTCLOUD_IMAGE"
docker compose up -d
node scripts/ci/wait-nextcloud.mjs
docker compose exec -T nextcloud sh -c 'mkdir -p custom_apps/mediaannotations && cp -a /app-src/build/sign/mediaannotations/. custom_apps/mediaannotations/ && chown -R www-data:www-data custom_apps/mediaannotations'
if [[ "${NC_PREVIEW_FORCE_APP:-0}" == 1 ]]; then
 docker compose exec -T -u www-data nextcloud php occ app:enable --force mediaannotations
else
 docker compose exec -T -u www-data nextcloud php occ app:enable mediaannotations
fi
docker compose exec -T -u www-data nextcloud php occ upgrade
docker compose exec -T -u www-data nextcloud php occ app:disable firstrunwizard
docker compose exec -T -u www-data nextcloud php occ config:system:set trusted_domains 1 --value=localhost
docker compose exec -T -u www-data nextcloud php occ config:system:set trusted_domains 2 --value=127.0.0.1
docker compose exec -T -u www-data nextcloud php occ config:system:set appstoreenabled --type=boolean --value=false
# App defaults apply to new previews; keep saved admin choices on restarts.
bash scripts/ci/provision-users.sh "$preview_user:$preview_password"
# Avoid overwriting annotated fixtures when restarting the preview.
for media in 'Zeichnung testen.png' 'Video testen.mp4'; do
  if docker compose exec -T -u www-data -e PREVIEW_USER="$preview_user" -e PREVIEW_MEDIA="$media" nextcloud php -r '
    require "lib/base.php";
    $folder = \OCP\Server::get(\OCP\Files\IRootFolder::class)->getUserFolder(getenv("PREVIEW_USER"));
    exit($folder->nodeExists(getenv("PREVIEW_MEDIA")) ? 0 : 1);
  '; then continue; fi
  fixture=e2e/fixtures/nextcloud.png.base64
  [[ "$media" != *.mp4 ]] || fixture=e2e/fixtures/nextcloud.mp4.base64
  NC_USERNAME="$preview_user" NC_PASSWORD="$preview_password" NC_MEDIA_FILE="$media" NC_FIXTURE_BASE64_PATH="$fixture" node scripts/ci/upload-fixture.mjs
done
# Preview builds keep the release version, so invalidate the browser asset URLs.
docker compose exec -T -u www-data nextcloud php occ config:app:set theming cachebuster --value="$(date +%s)"
# Reload PHP after replacing a build, including long-lived opcache entries.
docker compose exec -T nextcloud apachectl graceful
echo "Preview: $NC_BASE_URL (account: $preview_user)"
