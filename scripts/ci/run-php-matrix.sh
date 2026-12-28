#!/usr/bin/env bash
# Explicit backend subset. Call test:light/test:full for profile defaults.
# Requires Docker, git, Python 3; the preview/browser instance is never touched.
set -euo pipefail
repo="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$repo"
export NC_VERSION="${NC_VERSION:-34}"
image="$(node scripts/ci/nextcloud-version.mjs image)"
core_ref="$(node scripts/ci/nextcloud-version.mjs coreRef)"
php_versions="${NC_MATRIX_PHP_VERSIONS:-8.4}"
databases="${NC_MATRIX_DATABASES:-mysql}"
output="${NC_MATRIX_OUTPUT:-$repo/build/acceptance/php-matrix/nc$NC_VERSION}"
mkdir -p "$output"
output="$(cd "$output" && pwd)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/ma-nc${NC_VERSION}-matrix.XXXXXX")"
project="ma-nc${NC_VERSION}-php-matrix-$$"
compose=(docker compose -p "$project" -f "$repo/scripts/ci/docker-compose.php-matrix.yml")
source_container=""
case_container=""
cleanup() {
  [[ -z "$case_container" ]] || docker rm -f "$case_container" >/dev/null 2>&1 || true
  [[ -z "$source_container" ]] || docker rm -f "$source_container" >/dev/null 2>&1 || true
  "${compose[@]}" down -v >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT
# Runtime from the published image; core test harness from its supported branch.
source_container="$(docker create "$image")"
mkdir -p "$scratch/server"
docker cp "$source_container:/usr/src/nextcloud/." "$scratch/server/"
docker rm "$source_container" >/dev/null
source_container=""
cache="$repo/build/cache"
mkdir -p "$cache"
if [[ -n "${NC_MATRIX_TEST_SOURCE:-}" ]]; then
  cp -R "$NC_MATRIX_TEST_SOURCE/tests" "$scratch/server/tests"
else
  if [[ ! -d "$cache/$core_ref/tests" ]]; then
    git clone --depth 1 --branch "$core_ref" --filter=blob:none --sparse https://github.com/nextcloud/server.git "$scratch/core-tests" > "$output/core-tests.log" 2>&1
    git -C "$scratch/core-tests" sparse-checkout set tests
    mkdir -p "$cache/$core_ref"
    cp -R "$scratch/core-tests/tests" "$cache/$core_ref/tests"
  fi
  cp -R "$cache/$core_ref/tests" "$scratch/server/tests"
fi
mkdir -p "$scratch/server/apps/mediaannotations"
if [[ -n "${NC_MATRIX_PHPUNIT:-}" ]]; then
  cp "$NC_MATRIX_PHPUNIT" "$scratch/phpunit.phar"
else
  if [[ ! -f "$cache/phpunit-11.5.57.phar" ]]; then
    docker run --rm -v "$cache:/matrix" "$image" php -r 'copy("https://phar.phpunit.de/phpunit-11.5.57.phar", "/matrix/phpunit-11.5.57.phar") || exit(1);'
  fi
  cp "$cache/phpunit-11.5.57.phar" "$scratch/phpunit.phar"
fi
services=()
[[ "$databases" != *mysql* ]] || services+=(mysql)
[[ "$databases" != *pgsql* ]] || services+=(pgsql)
if [[ ${#services[@]} -gt 0 ]]; then "${compose[@]}" up -d --wait "${services[@]}" > "$output/databases.log" 2>&1; fi
network_args=(--network bridge)
if [[ ${#services[@]} -gt 0 ]]; then network_args=(--network "${project}_default"); fi
failed=0
for version in $php_versions; do
  [[ " $(node scripts/ci/nextcloud-version.mjs php) " == *" $version "* ]] || { echo "Unsupported PHP $version" >&2; exit 2; }
  echo "[matrix] Preparing PHP $version"
  docker build --build-arg "PHP_VERSION=$version" -t "ma-php:$version" -f "$repo/scripts/ci/php-matrix.Dockerfile" "$repo" > "$output/build-$version.log" 2>&1
  for database in $databases; do
    case "$database" in sqlite|mysql|pgsql) ;; *) echo "Unknown database: $database" >&2; exit 2 ;; esac
    case_start=$SECONDS
    name="php${version}-${database}"
    case_dir="$scratch/$name"
    mkdir -p "$case_dir/config" "$case_dir/data"
    rm -f "$output/$name.xml"
    dbname="ma_${version//./}_${database}"
    if [[ "$database" = mysql ]]; then
      "${compose[@]}" exec -T mysql mariadb -uroot -pMatrix-NC33-2026 -e "CREATE DATABASE $dbname;"
    elif [[ "$database" = pgsql ]]; then
      "${compose[@]}" exec -T pgsql createdb -U postgres "$dbname"
    fi
    echo "[matrix] Testing $name"
    case_container="${project}-${name}"
    if docker run --name "$case_container" --rm "${network_args[@]}" \
      -v "$scratch/server:/var/www/html:ro" \
      -v "$repo:/var/www/html/apps/mediaannotations:ro" \
      -v "$scratch/phpunit.phar:/phpunit.phar:ro" \
      -v "$case_dir:/matrix" -v "$case_dir/config:/var/www/html/config" -v "$output:/results" \
      -e NEXTCLOUD_CONFIG_DIR=/var/www/html/config -e CONFIG_DIR=config \
      -e MEDIAANNOTATIONS_TEST_ISOLATED=1 \
      -e "MATRIX_DATABASE=$database" -e "MATRIX_DBNAME=$dbname" -e "MATRIX_NAME=$name" \
      "ma-php:$version" bash -eu -c '
        # The container owns the private log; export it before --rm removes it.
        # Reading the bind mount from the Linux runner fails on mode-0640 logs.
        trap '\''status=$?; if [[ -f /matrix/data/nextcloud.log ]]; then cp /matrix/data/nextcloud.log "/results/$MATRIX_NAME-nextcloud.log"; chmod 0644 "/results/$MATRIX_NAME-nextcloud.log"; fi; exit "$status"'\'' EXIT
        args=(--database "$MATRIX_DATABASE" --database-name "$MATRIX_DBNAME")
        case "$MATRIX_DATABASE" in
          mysql) args+=(--database-host mysql --database-user root --database-pass Matrix-NC33-2026);;
          pgsql) args+=(--database-host pgsql --database-user postgres --database-pass Matrix-NC33-2026);;
        esac
        php --version
        php occ maintenance:install --no-interaction "${args[@]}" --admin-user admin --admin-pass Matrix-NC33-2026 --data-dir /matrix/data
        php occ app:enable mediaannotations
        php occ status
        cd apps/mediaannotations
        php /phpunit.phar -c phpunit.xml --do-not-cache-result --fail-on-empty-test-suite --fail-on-skipped --fail-on-incomplete --log-junit "/results/$MATRIX_NAME.xml"
        test -s "/results/$MATRIX_NAME.xml"
      ' > "$output/$name.log" 2>&1; then
      echo "[matrix] PASS $name"
    else
      echo "[matrix] FAIL $name (see $output/$name.log)"
      failed=1
    fi
    case_container=""
    echo "$((SECONDS-case_start))" > "$output/$name.seconds"
  done
done
python3 - "$output" "$NC_VERSION" "$image" "$core_ref" <<'PY'
import json, pathlib, sys, re, xml.etree.ElementTree as ET
root = pathlib.Path(sys.argv[1]); results = []
for path in sorted(root.glob('php*-*.xml')):
    tree = ET.parse(path); suites = tree.findall('.//testsuite')
    leaves = [s for s in suites if not s.findall('testsuite')]
    counts = {key: sum(int(s.get(key, 0)) for s in leaves) for key in ('tests', 'assertions', 'failures', 'errors', 'skipped')}
    log = path.with_suffix('.log').read_text()
    php = re.search(r'Runtime:\s+PHP ([0-9.]+)', log)
    server = re.search(r'versionstring:\s+([0-9.]+)', log)
    results.append({'case': path.stem, 'nextcloud': sys.argv[2], 'image': sys.argv[3], 'coreRef': sys.argv[4], 'php': php.group(1) if php else None, 'serverVersion': server.group(1) if server else None, 'seconds': int(path.with_suffix('.seconds').read_text()), **counts})
(root / 'results.json').write_text(json.dumps(results, indent=2) + '\n')
PY
exit "$failed"
