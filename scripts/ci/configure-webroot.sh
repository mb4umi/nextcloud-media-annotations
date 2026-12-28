#!/usr/bin/env bash
# Disposable Docker test instance only. Run after initial Nextcloud readiness.
set -euo pipefail
root="${NC_TEST_WEBROOT:-}"
case "$root" in ''|/nextcloud) ;; *) echo 'NC_TEST_WEBROOT must be empty or /nextcloud' >&2; exit 2 ;; esac
docker compose exec -T -e NC_TEST_WEBROOT="$root" -e NC_TEST_URL="${NC_BASE_URL:-http://127.0.0.1:8080}" nextcloud php -r '
$root = getenv("NC_TEST_WEBROOT");
// The image supplies a fixed RewriteBase through an extra config file.
$config = ["htaccess.RewriteBase" => $root ?: "/", "overwritewebroot" => $root, "overwrite.cli.url" => getenv("NC_TEST_URL")];
file_put_contents("config/zz-mediaannotations-ci.config.php", "<?php\n\$CONFIG = " . var_export($config, true) . ";\n");
file_put_contents("/etc/apache2/conf-enabled/mediaannotations-ci-webroot.conf", $root ? "Alias /nextcloud /var/www/html\n" : "# Server root\n");
'
docker compose exec -T nextcloud php occ maintenance:update:htaccess
docker compose exec -T nextcloud apachectl graceful
