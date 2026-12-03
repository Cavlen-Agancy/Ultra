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
