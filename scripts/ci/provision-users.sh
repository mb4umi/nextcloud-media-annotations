#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "usage: $0 user:pass [user:pass ...]" >&2
  exit 2
fi

for pair in "$@"; do
  user="${pair%%:*}"
  pass="${pair#*:}"
  if [[ -z "${user}" || -z "${pass}" || "${user}" == "${pass}" ]]; then
    echo "Invalid user pair: '${pair}' (expected user:pass)" >&2
    exit 2
  fi

  echo "[provision-users] Ensuring user '${user}' exists"
  if docker compose exec -T -u www-data nextcloud php occ user:info "${user}" >/dev/null 2>&1; then
    :
  else
    OC_PASS="${pass}" docker compose exec -T -u www-data -e OC_PASS="${pass}" nextcloud php occ user:add "${user}" --password-from-env --display-name "${user}"
  fi

  echo "[provision-users] Resetting password for '${user}'"
  OC_PASS="${pass}" docker compose exec -T -u www-data -e OC_PASS="${pass}" nextcloud php occ user:resetpassword "${user}" --password-from-env
  if [[ -n "${NC_TEST_LANGUAGE:-}" ]]; then
    docker compose exec -T -u www-data nextcloud php occ user:setting "${user}" core lang "$NC_TEST_LANGUAGE"
  fi
done

