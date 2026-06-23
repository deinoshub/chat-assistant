#!/usr/bin/env bash
# Restore Postgres from a pg_dump file.
#
# Usage:
#   ./restore-postgres.sh /var/backups/chat-assistant/chat-assistant-20260624T030000Z.sql.gz
#   ./restore-postgres.sh --from-s3 chat-assistant-20260624T030000Z.sql.gz
#   SKIP_CONFIRM=1 ./restore-postgres.sh path/to/dump.sql.gz   # for cron / scripts
#
# DESTRUCTIVE: drops and recreates the database. Use with care.

set -euo pipefail

# ---------------------------------------------------------------------------
# Parse args
# ---------------------------------------------------------------------------

FROM_S3=0
BACKUP_FILE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --from-s3)
      FROM_S3=1
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [--from-s3] <backup-file>"
      echo "  --from-s3          download from S3_BUCKET instead of local path"
      exit 0
      ;;
    *)
      BACKUP_FILE="$1"
      shift
      ;;
  esac
done

if [ -z "${BACKUP_FILE}" ]; then
  echo "Usage: $0 [--from-s3] <backup-file>" >&2
  exit 1
fi

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

CONTAINER_NAME="${POSTGRES_CONTAINER:-chat-assistant-postgres-1}"
DB_USER="${POSTGRES_USER:-chat_assistant}"
DB_NAME="${POSTGRES_DB:-chat_assistant}"
S3_BUCKET="${S3_BUCKET:-}"
S3_ENDPOINT="${S3_ENDPOINT:-}"

# ---------------------------------------------------------------------------
# Confirm
# ---------------------------------------------------------------------------

if [ "${SKIP_CONFIRM:-0}" != "1" ]; then
  echo "DANGER: this will DROP and RECREATE the database '${DB_NAME}'."
  echo "Backup to restore: ${BACKUP_FILE}"
  echo -n "Type 'yes' to continue: "
  read -r confirm
  if [ "${confirm}" != "yes" ]; then
    echo "Aborted."
    exit 1
  fi
fi

# ---------------------------------------------------------------------------
# Resolve backup file (download from S3 if needed)
# ---------------------------------------------------------------------------

TMP_FILE="$(mktemp /tmp/chat-assistant-restore-XXXXXX.sql.gz)"
trap 'rm -f "${TMP_FILE}"' EXIT

if [ "${FROM_S3}" = "1" ]; then
  if [ -z "${S3_BUCKET}" ]; then
    echo "S3_BUCKET must be set when --from-s3 is used" >&2
    exit 1
  fi
  AWS_ARGS=()
  if [ -n "${S3_ENDPOINT}" ]; then
    AWS_ARGS+=(--endpoint-url "${S3_ENDPOINT}")
  fi
  echo "[restore] downloading s3://${S3_BUCKET}/${BACKUP_FILE}"
  aws "${AWS_ARGS[@]}" s3 cp "${S3_BUCKET}/${BACKUP_FILE}" "${TMP_FILE}"
else
  if [ ! -f "${BACKUP_FILE}" ]; then
    echo "[restore] file not found: ${BACKUP_FILE}" >&2
    exit 1
  fi
  echo "[restore] using local file ${BACKUP_FILE}"
  cp "${BACKUP_FILE}" "${TMP_FILE}"
fi

# ---------------------------------------------------------------------------
# Decompress
# ---------------------------------------------------------------------------

DECOMPRESSED="${TMP_FILE%.gz}"
gunzip -c "${TMP_FILE}" > "${DECOMPRESSED}"

# ---------------------------------------------------------------------------
# Drop + recreate database
# ---------------------------------------------------------------------------

echo "[restore] dropping and recreating database ${DB_NAME}"

docker exec -e PGPASSWORD="${POSTGRES_PASSWORD:-}" \
  "${CONTAINER_NAME}" \
  psql --username="${DB_USER}" --dbname=postgres \
  -c "DROP DATABASE IF EXISTS ${DB_NAME};"

docker exec -e PGPASSWORD="${POSTGRES_PASSWORD:-}" \
  "${CONTAINER_NAME}" \
  psql --username="${DB_USER}" --dbname=postgres \
  -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"

# ---------------------------------------------------------------------------
# Apply schema + data
# ---------------------------------------------------------------------------

echo "[restore] applying schema and data"
docker exec -e PGPASSWORD="${POSTGRES_PASSWORD:-}" \
  -i "${CONTAINER_NAME}" \
  pg_restore \
    --username="${DB_USER}" \
    --dbname="${DB_NAME}" \
    --no-owner \
    --no-privileges \
    --jobs=4 \
    < "${DECOMPRESSED}"

# ---------------------------------------------------------------------------
# Re-apply migrations (idempotent — should be a no-op after restore)
# ---------------------------------------------------------------------------

echo "[restore] re-applying migrations"
docker compose run --rm migrator || true

echo "[restore] done"
