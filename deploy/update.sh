#!/usr/bin/env bash
set -euo pipefail

# One-command updater for a SkyLocker Cloud VPS checkout at /opt/skylocker.
# Builds both the Express server and the Cloud-enabled React frontend, then restarts systemd.

APP_DIR="${APP_DIR:-/opt/skylocker}"
BRANCH="${BRANCH:-main}"

cd "$APP_DIR"
git fetch origin "$BRANCH"
git checkout "$BRANCH"
git pull --ff-only origin "$BRANCH"

cd "$APP_DIR/server"
npm ci
npm run build

cd "$APP_DIR/web"
npm ci
VITE_CLOUD_ENABLED=true npm run build

sudo systemctl restart skylocker
sudo systemctl status skylocker --no-pager -l | head -n 20
