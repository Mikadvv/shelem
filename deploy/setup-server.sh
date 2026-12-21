#!/usr/bin/env bash
set -euo pipefail

# Run this script directly on your Ubuntu/Debian VPS where Go >= 1.23 and PostgreSQL are installed.
# Usage: sudo bash deploy/setup-server.sh

SRC_DIR="$(pwd)"
APP_ROOT="/opt/shelem"
ENV_FILE="/etc/shelem/shelem-api.env"

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root (sudo bash deploy/setup-server.sh)"
  exit 1
fi

id -u shelem >/dev/null 2>&1 || useradd --system --home-dir "$APP_ROOT" --shell /usr/sbin/nologin shelem
mkdir -p "$APP_ROOT/bin" "$APP_ROOT/go-backend" /etc/shelem

cp -r "$SRC_DIR/go-backend/"* "$APP_ROOT/go-backend/"
if [[ ! -f "$ENV_FILE" ]]; then
  cp "$SRC_DIR/deploy/.env.server.example" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "Created $ENV_FILE — EDIT DATABASE_URL with your real Postgres password, then re-run."
  exit 0
fi

# Build Go binary
cd "$APP_ROOT/go-backend"
go mod tidy
CGO_ENABLED=0 go build -o "$APP_ROOT/bin/shelem-api" ./cmd/server
chown -R shelem:shelem "$APP_ROOT"

# Apply PostgreSQL migrations
set -a
# shellcheck source=/dev/null
source "$ENV_FILE"
set +a
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$APP_ROOT/go-backend/migrations/001_shelem_schema.sql"
if [[ -f "$SRC_DIR/wallet-service/migrations/001_wallet_ledger.sql" ]]; then
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$SRC_DIR/wallet-service/migrations/001_wallet_ledger.sql"
fi

# Install and start systemd service
cp "$SRC_DIR/deploy/shelem-api.service" /etc/systemd/system/shelem-api.service
systemctl daemon-reload
systemctl enable shelem-api
systemctl restart shelem-api
systemctl status shelem-api --no-pager

echo "Done. Check health: curl http://127.0.0.1:${PORT:-8080}/healthz"
