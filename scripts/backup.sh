#!/usr/bin/env bash
# On-server backup: Postgres dump + the app's volume directories.
# Called by .github/workflows/backup.yml on the GitHub runner. This script only
# writes local files and keeps KEEP_DAYS of them: the encryption passphrase and
# the B2 credentials never reach this server.
#
# To reuse this for another project change only the CONFIG block below.
set -euo pipefail

# ---- CONFIG -----------------------------------------------------------------
APP_DIR="${APP_DIR:-/opt/apps/projects/ultra}"
DB_CONTAINER="${DB_CONTAINER:-ultra_postgres}"
DB_USER="${DB_USER:-ultra}"
DB_NAME="${DB_NAME:-ultra_db}"
BACKUP_VOLUMES="${BACKUP_VOLUMES:-ultra_uploads:uploads ultra_storage:storage}"
# -----------------------------------------------------------------------------

BACKUP_DIR="${BACKUP_DIR:-$APP_DIR/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
MAX_VOLUME_KB="${MAX_VOLUME_KB:-2097152}"   # 2 GB per volume; bigger is skipped, never surprises the disk
HELPER_IMAGE="${HELPER_IMAGE:-postgres:16-alpine}"

cd "$APP_DIR"
mkdir -p "$BACKUP_DIR"

set -a
# shellcheck disable=SC1091
. ./.env
set +a
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"

STAMP="$(date -u +%Y%m%d-%H%M%S)"

# Database dump.
DB_FILE="$BACKUP_DIR/db-$STAMP.sql.gz"
docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" "$DB_CONTAINER" \
  pg_dump -U "$DB_USER" -d "$DB_NAME" --no-owner --no-privileges | gzip > "$DB_FILE"
gzip -t "$DB_FILE"
echo "BACKUP_FILE=db-$STAMP.sql.gz"

# Volume directories.
for pair in $BACKUP_VOLUMES; do
  vol="${pair%%:*}"
  label="${pair##*:}"
  need_kb="$(docker run --rm --entrypoint du -v "$vol":/d:ro "$HELPER_IMAGE" -sk /d 2>/dev/null | cut -f1 || true)"
  avail_kb="$(df -Pk "$BACKUP_DIR" | awk 'NR==2{print $4}')"
  if [ -n "$need_kb" ] && [ "$need_kb" -gt "$MAX_VOLUME_KB" ]; then
    echo "WARNING: $label volume is ${need_kb}KB, over the ${MAX_VOLUME_KB}KB cap, skipped. Tell the owner." >&2
    continue
  fi
  if [ -n "$need_kb" ] && [ -n "$avail_kb" ] && [ "$((need_kb * 3))" -gt "$avail_kb" ]; then
    echo "WARNING: not enough free disk for $label (need ~${need_kb}KB x3, have ${avail_kb}KB), skipped." >&2
    continue
  fi
  out="$BACKUP_DIR/$label-$STAMP.tar.gz"
  docker run --rm --entrypoint tar -v "$vol":/d:ro "$HELPER_IMAGE" -czf - -C /d . > "$out"
  tar tzf "$out" > /dev/null
  echo "BACKUP_FILE=$label-$STAMP.tar.gz"
done

# Retention: drop local copies older than KEEP_DAYS.
find "$BACKUP_DIR" -type f \( -name 'db-*.sql.gz' -o -name '*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete

echo "Backup complete: $STAMP"
