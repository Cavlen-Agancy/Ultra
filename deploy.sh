#!/usr/bin/env bash
# Production deploy for Ultra on the shared VPS.
# The image is built by GitHub Actions and pushed to GHCR. This script NEVER
# builds: it pulls the given image, migrates, recreates the app and waits for
# health. If the new app is not healthy it rolls back to the previous image.
#
# Required env:  ULTRA_IMAGE   full image ref, e.g. ghcr.io/cavlen-agancy/ultra:<sha>
# Optional env:  GHCR_USER     with the GHCR token on stdin, logs in before pull
#                              (skipped when the image is already local/public)
set -euo pipefail

cd "$(dirname "$0")"

: "${ULTRA_IMAGE:?ULTRA_IMAGE is required (ghcr.io/cavlen-agancy/ultra:<tag>)}"
export ULTRA_IMAGE

COMPOSE_FILE="docker-compose.prod.yml"
APP_CONTAINER="ultra_app"
MIGRATE_CONTAINER="ultra_migrate"
LOCK="/var/lock/ultra-deploy.lock"
WAIT_SECONDS=150
LOGS_LINES=40
PREV_FILE=".previous-image"

# Serialized: wait until any previous deploy finishes.
exec 9>"$LOCK"
flock 9

step() { echo -e "\n==> $1"; }
compose() { docker compose -f "$COMPOSE_FILE" "$@"; }

# Remember what is running now so we can roll back.
PREV_IMAGE="$(docker inspect -f '{{.Config.Image}}' "$APP_CONTAINER" 2>/dev/null || true)"

if [ -n "${GHCR_USER:-}" ] && [ ! -t 0 ]; then
  step "log in to ghcr.io"
  docker login ghcr.io -u "$GHCR_USER" --password-stdin
  trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
fi

step "pull $ULTRA_IMAGE (no build on the server)"
docker pull "$ULTRA_IMAGE"

step "server .env: make sure currency and site URL are set (values are never printed)"
ensure_env() {
  # ensure_env KEY VALUE [replace-if-equal]: set when missing/empty (or equal to the placeholder).
  local key="$1" val="$2" bad="${3:-}" cur
  [ -f .env ] || { echo "no .env found, skipping $key"; return 0; }
  cur="$(grep -E "^${key}=" .env | tail -n1 | cut -d= -f2- | tr -d '"' | tr -d "'" || true)"
  if [ -z "$cur" ] || { [ -n "$bad" ] && [ "${cur^^}" = "$bad" ]; }; then
    sed -i -E "/^${key}=/d" .env
    printf '%s=%s\n' "$key" "$val" >> .env
    echo "set $key"
  else
    echo "$key already set, left unchanged"
  fi
}
ensure_env PAYMENT_CURRENCY EGP XXX
ensure_env NUXT_PUBLIC_SITE_URL "${SITE_URL:-https://ultra.2.24.50.216.sslip.io}"

step "database backup before migrations (pg_dump, kept on the server outside the repo)"
BACKUP_DIR="${BACKUP_DIR:-/opt/apps/backups/ultra}"
mkdir -p "$BACKUP_DIR" 2>/dev/null || { BACKUP_DIR="$HOME/ultra-backups"; mkdir -p "$BACKUP_DIR"; }
if ! docker inspect -f '{{.State.Running}}' ultra_postgres 2>/dev/null | grep -q true; then
  echo "ultra_postgres is not running, cannot back up. Aborting before any migration."
  exit 1
fi
BACKUP_FILE="$BACKUP_DIR/ultra-$(date +%Y%m%d-%H%M%S).dump"
if ! docker exec ultra_postgres pg_dump -U ultra -d ultra_db -Fc > "$BACKUP_FILE"; then
  rm -f "$BACKUP_FILE"
  echo "Backup FAILED. Aborting before any migration; the app is untouched."
  exit 1
fi
if [ ! -s "$BACKUP_FILE" ]; then
  rm -f "$BACKUP_FILE"; echo "Backup file is empty. Aborting."; exit 1
fi
echo "Backup saved: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))"
# keep the 14 newest backups
ls -1t "$BACKUP_DIR"/ultra-*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f

step "uploads backup (tar of the storage volume, read-only; non-fatal)"
FILES_KEEP=14
MAX_VOLUME_KB="${MAX_VOLUME_KB:-2097152}"  # 2GB: bigger volumes are skipped with a warning, never surprise the disk
backup_volume() {
  # backup_volume MOUNT_DEST LABEL
  local dest="$1" label="$2" vol out avail_kb need_kb
  vol="$(docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$dest\"}}{{.Name}}{{end}}{{end}}" "$APP_CONTAINER" 2>/dev/null || true)"
  [ -n "$vol" ] || { echo "no volume mounted at $dest, skipping $label"; return 0; }
  need_kb="$(docker run --rm --entrypoint du -v "$vol":/s:ro "$ULTRA_IMAGE" -sk /s 2>/dev/null | cut -f1 || true)"
  avail_kb="$(df -Pk "$BACKUP_DIR" | awk 'NR==2{print $4}')"
  echo "$label volume size: ${need_kb:-unknown}KB"
  if [ -n "$need_kb" ] && [ "$need_kb" -gt "$MAX_VOLUME_KB" ]; then
    echo "WARNING: $label volume is larger than ${MAX_VOLUME_KB}KB, backup skipped. Tell the owner."; return 0
  fi
  if [ -n "$need_kb" ] && [ -n "$avail_kb" ] && [ "$((need_kb * 3))" -gt "$avail_kb" ]; then
    echo "WARNING: not enough free disk for $label backup (need ~${need_kb}KB x3, have ${avail_kb}KB). Skipped."; return 0
  fi
  out="$BACKUP_DIR/ultra-$label-$(date +%Y%m%d-%H%M%S).tar.gz"
  if docker run --rm --entrypoint tar -v "$vol":/s:ro "$ULTRA_IMAGE" -czf - -C /s --exclude=./.cache . > "$out" 2>/dev/null && [ -s "$out" ]; then
    echo "Backup saved: $out ($(du -h "$out" | cut -f1))"
  else
    rm -f "$out"; echo "WARNING: $label backup failed (deploy continues; database backup is already safe)."
  fi
  ls -1t "$BACKUP_DIR"/ultra-"$label"-*.tar.gz 2>/dev/null | tail -n +$((FILES_KEEP + 1)) | xargs -r rm -f
}
backup_volume /app/storage storage
backup_volume /app/public/uploads uploads

step "ensure external network 'proxy' exists"
docker network inspect proxy >/dev/null 2>&1 || docker network create proxy

step "apply migrations (one-shot migrate service)"
docker rm -f "$MIGRATE_CONTAINER" >/dev/null 2>&1 || true
compose up -d migrate
MIGRATE_RC="$(docker wait "$MIGRATE_CONTAINER" 2>/dev/null || echo 1)"
if [ "$MIGRATE_RC" != "0" ]; then
  echo "Migration FAILED (exit code $MIGRATE_RC). Last logs:"
  docker logs --tail="$LOGS_LINES" "$MIGRATE_CONTAINER" 2>/dev/null || true
  echo "App was NOT recreated; the previous version is still running."
  exit 1
fi

wait_healthy() {
  local i status
  for i in $(seq 1 "$WAIT_SECONDS"); do
    status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}no-health{{end}}' "$APP_CONTAINER" 2>/dev/null || echo missing)"
    if [ "$status" = "healthy" ]; then return 0; fi
    sleep 1
  done
  STATUS="$status"
  return 1
}

step "recreate app container ($APP_CONTAINER) on $ULTRA_IMAGE"
compose up -d --force-recreate app

step "wait up to ${WAIT_SECONDS}s for $APP_CONTAINER to become healthy"
STATUS=""
if wait_healthy; then
  echo "$ULTRA_IMAGE" > "$PREV_FILE"
  step "prune dangling images (dangling only, never other projects' images)"
  docker image prune -f
  step "prune old Ultra images (keep current + previous for rollback)"
  BEFORE="$(docker system df --format '{{.Type}} {{.Size}}' 2>/dev/null | awk '$1=="Images"{print $2}')"
  KEEP="$ULTRA_IMAGE $PREV_IMAGE"
  docker images --no-trunc --format '{{.Repository}}:{{.Tag}}' | grep -i '^ghcr.io/cavlen-agancy/ultra:' | while read -r img; do
    case " $KEEP " in *" $img "*) continue;; esac
    docker rmi "$img" >/dev/null 2>&1 && echo "removed $img" || true
  done
  docker image prune -f >/dev/null 2>&1 || true
  AFTER="$(docker system df --format '{{.Type}} {{.Size}}' 2>/dev/null | awk '$1=="Images"{print $2}')"
  echo "Docker images size: before=${BEFORE:-?} after=${AFTER:-?}"
  df -h / | tail -1
  step "last $LOGS_LINES log lines of $APP_CONTAINER"
  compose logs --tail="$LOGS_LINES" app
  echo ""
  echo "Deploy OK: migration completed, $APP_CONTAINER is healthy on $ULTRA_IMAGE."
  exit 0
fi

echo ""
echo "FAILED: $APP_CONTAINER not healthy within ${WAIT_SECONDS}s (last status: ${STATUS:-unknown})."
compose logs --tail="$LOGS_LINES" app || true

if [ -n "$PREV_IMAGE" ] && [ "$PREV_IMAGE" != "$ULTRA_IMAGE" ] && docker image inspect "$PREV_IMAGE" >/dev/null 2>&1; then
  step "ROLLBACK to $PREV_IMAGE"
  ULTRA_IMAGE="$PREV_IMAGE" compose up -d --force-recreate app
  if ULTRA_IMAGE="$PREV_IMAGE" wait_healthy; then
    echo "Rolled back: $APP_CONTAINER is healthy on $PREV_IMAGE. Deploy of $ULTRA_IMAGE FAILED."
  else
    echo "Rollback image also not healthy. Manual action needed."
  fi
else
  echo "No previous image available to roll back to."
fi
exit 1
