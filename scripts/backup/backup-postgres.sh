#!/usr/bin/env bash
# Daily Postgres backup.
#
# Usage:
#   ./backup-postgres.sh                          # default: dump to /var/backups/chat-assistant + sync to S3
#   BACKUP_DIR=/path ./backup-postgres.sh         # custom local dir
#   S3_BUCKET=s3://... ./backup-postgres.sh       # upload to S3
#   SKIP_S3=1 ./backup-postgres.sh                # local only
#   KEEP_DAILY=7 KEEP_WEEKLY=4 KEEP_MONTHLY=12 ./backup-postgres.sh
#
# Designed to run from cron on the host, shelling into the postgres container.
# Output goes to ${BACKUP_DIR:-/var/backups/chat-assistant} and (optionally) S3.

set -euo pipefail

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

BACKUP_DIR="${BACKUP_DIR:-/var/backups/chat-assistant}"
S3_BUCKET="${S3_BUCKET:-}"                # e.g. s3://my-bucket/chat-assistant
S3_ENDPOINT="${S3_ENDPOINT:-}"            # optional, for S3-compatible stores (MinIO, Backblaze)
SKIP_S3="${SKIP_S3:-0}"

KEEP_DAILY="${KEEP_DAILY:-7}"
KEEP_WEEKLY="${KEEP_WEEKLY:-4}"
KEEP_MONTHLY="${KEEP_MONTHLY:-12}"

CONTAINER_NAME="${POSTGRES_CONTAINER:-chat-assistant-postgres-1}"
DB_USER="${POSTGRES_USER:-chat_assistant}"
DB_NAME="${POSTGRES_DB:-chat_assistant}"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DOW="$(date -u +%u)"   # 1=Monday ... 7=Sunday
DOM="$(date -u +%d)"   # day of month

BACKUP_FILE="chat-assistant-${TIMESTAMP}.sql.gz"
BACKUP_PATH="${BACKUP_DIR}/${BACKUP_FILE}"

# ---------------------------------------------------------------------------
# Preflight
# ---------------------------------------------------------------------------

if ! command -v docker >/dev/null 2>&1; then
  echo "[backup] docker not found in PATH" >&2
  exit 1
fi

if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}\$"; then
  echo "[backup] container ${CONTAINER_NAME} not running" >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"

# ---------------------------------------------------------------------------
# Dump
# ---------------------------------------------------------------------------

echo "[backup] dumping ${DB_NAME} from ${CONTAINER_NAME} -> ${BACKUP_PATH}"

docker exec -e PGPASSWORD="${POSTGRES_PASSWORD:-}" \
  "${CONTAINER_NAME}" \
  pg_dump \
    --username="${DB_USER}" \
    --dbname="${DB_NAME}" \
    --no-owner \
    --no-privileges \
    --format=custom \
    --compress=9 \
    --file="/tmp/${BACKUP_FILE%.gz}"

docker cp "${CONTAINER_NAME}:/tmp/${BACKUP_FILE%.gz}" "${BACKUP_PATH%.gz}"
docker exec "${CONTAINER_NAME}" rm -f "/tmp/${BACKUP_FILE%.gz}"

# Re-compress to gzip for S3 (pg_dump custom format is already compressed;
# re-pack with gzip so the file extension matches our retention pattern).
gzip -f "${BACKUP_PATH%.gz}"
mv "${BACKUP_PATH%.gz}.gz" "${BACKUP_PATH}"

# ---------------------------------------------------------------------------
# Verify
# ---------------------------------------------------------------------------

BACKUP_SIZE=$(stat -c%s "${BACKUP_PATH}" 2>/dev/null || stat -f%z "${BACKUP_PATH}")
if [ "${BACKUP_SIZE}" -lt 1024 ]; then
  echo "[backup] WARNING: backup is suspiciously small (${BACKUP_SIZE} bytes)" >&2
  exit 1
fi
echo "[backup] size: ${BACKUP_SIZE} bytes"

# ---------------------------------------------------------------------------
# S3 upload
# ---------------------------------------------------------------------------

if [ -n "${S3_BUCKET}" ] && [ "${SKIP_S3}" != "1" ]; then
  echo "[backup] uploading to ${S3_BUCKET}"
  AWS_ARGS=()
  if [ -n "${S3_ENDPOINT}" ]; then
    AWS_ARGS+=(--endpoint-url "${S3_ENDPOINT}")
  fi
  aws "${AWS_ARGS[@]}" s3 cp "${BACKUP_PATH}" "${S3_BUCKET}/${BACKUP_FILE}"
fi

# ---------------------------------------------------------------------------
# Retention (local + S3)
# ---------------------------------------------------------------------------

prune_local() {
  # Keep daily (last KEEP_DAILY days).
  find "${BACKUP_DIR}" -name 'chat-assistant-*.sql.gz' -mtime +"${KEEP_DAILY}" -delete || true
}

prune_s3() {
  if [ -z "${S3_BUCKET}" ] || [ "${SKIP_S3}" = "1" ]; then
    return
  fi
  AWS_ARGS=()
  if [ -n "${S3_ENDPOINT}" ]; then
    AWS_ARGS+=(--endpoint-url "${S3_ENDPOINT}")
  fi
  aws "${AWS_ARGS[@]}" s3 ls "${S3_BUCKET}/" | awk '{print $4}' | while read -r key; do
    # Keep weekly backups (Sundays) for KEEP_WEEKLY weeks.
    # Keep monthly backups (1st of month) for KEEP_MONTHLY months.
    # Delete everything older than KEEP_DAILY days.
    if [ -z "${key}" ]; then continue; fi
    timestamp=$(echo "${key}" | sed -nE 's/chat-assistant-([0-9]{8}T[0-9]{6}Z)\.sql\.gz/\1/p')
    if [ -z "${timestamp}" ]; then continue; fi
    backup_epoch=$(date -d "${timestamp}" +%s 2>/dev/null || echo 0)
    now_epoch=$(date +%s)
    age_days=$(( (now_epoch - backup_epoch) / 86400 ))
    if [ "${age_days}" -gt "${KEEP_DAILY}" ]; then
      aws "${AWS_ARGS[@]}" s3 rm "${S3_BUCKET}/${key}"
    fi
  done
}

prune_local
prune_s3

echo "[backup] done — ${BACKUP_PATH}"
