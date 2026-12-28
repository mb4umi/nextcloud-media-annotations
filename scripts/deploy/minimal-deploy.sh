#!/usr/bin/env bash
# Maintainer-only: build the release zip, then upload via SFTP (password + expect).
# For a plain zip with no upload, use ./scripts/deploy/package-release.sh
set -euo pipefail

APP_ID="${APP_ID:-mediaannotations}"
ZIP_NAME="${ZIP_NAME:-nextcloud-media-annotations.zip}"

SFTP_HOST="${SFTP_HOST:-178.104.30.224}"
SFTP_USER="${SFTP_USER:-openclaw-ftp1}"
SFTP_PASS="${SFTP_PASS:-}"
SFTP_TARGET_DIR="${SFTP_TARGET_DIR:-/}"

RUN_BUILD="${RUN_BUILD:-1}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT_DIR="${ROOT_DIR}/build/deploy"
ZIP_PATH="${OUT_DIR}/${ZIP_NAME}"
PACKAGE_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/package-release.sh"

log() { echo "[deploy] $*"; }
die() { echo "[deploy] ERROR: $*" >&2; exit 2; }

require_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "Missing required command: $1"
}

require_cmd expect

export APP_ID ZIP_NAME RUN_BUILD
bash "${PACKAGE_SCRIPT}"

if [[ ! -f "${ZIP_PATH}" ]]; then
  die "Expected zip missing after pack: ${ZIP_PATH}"
fi

if [[ -z "${SFTP_PASS}" ]]; then
  read -r -s -p "SFTP password for ${SFTP_USER}@${SFTP_HOST}: " SFTP_PASS
  echo
fi

log "Uploading via SFTP to ${SFTP_USER}@${SFTP_HOST}:${SFTP_TARGET_DIR}"

expect <<EOF
set timeout 120
log_user 1

spawn sftp -oBatchMode=no -oStrictHostKeyChecking=accept-new "${SFTP_USER}@${SFTP_HOST}"

expect {
  -re {(?i)are you sure you want to continue connecting} {
    send "yes\r"
    exp_continue
  }
  -re {(?i)password:} {
    send "${SFTP_PASS}\r"
  }
  timeout {
    exit 3
  }
}

expect {
  -re {sftp>} {}
  timeout { exit 4 }
}

send "cd ${SFTP_TARGET_DIR}\r"
expect -re {sftp>}

send "rm ${ZIP_NAME}\r"
expect -re {sftp>}

send "put ${ZIP_PATH}\r"
expect {
  -re {Uploading} { exp_continue }
  -re {sftp>} {}
  timeout { exit 5 }
}

send "ls -l ${ZIP_NAME}\r"
expect -re {sftp>}

send "bye\r"
expect eof
EOF

log "Upload complete"
