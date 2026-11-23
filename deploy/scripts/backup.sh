#!/usr/bin/env bash
set -euo pipefail
set -o pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

require_env MYSQL_DATABASE MYSQL_ROOT_PASSWORD
require_command gzip
require_command docker

STAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_DIR="$ROOT_DIR/backups/$STAMP"
mkdir -p "$BACKUP_DIR"

ROOT_PASSWORD="$(env_value MYSQL_ROOT_PASSWORD)"
DATABASE="$(env_value MYSQL_DATABASE)"

MYSQL_PWD="$ROOT_PASSWORD" docker compose exec -T \
  -e MYSQL_PWD="$ROOT_PASSWORD" \
  -e BACKUP_DATABASE="$DATABASE" \
  db sh -c 'mysqldump -uroot --single-transaction --routines --events --triggers --quick --hex-blob "$BACKUP_DATABASE"' \
  | gzip > "$BACKUP_DIR/db.sql.gz"

BACKUP_ABS="$(cd "$BACKUP_DIR" && pwd)"
docker run --rm \
  -v "$BACKUP_ABS:/backup" \
  -v ai-tutor_uploads:/uploads:ro \
  busybox:1.36 \
  tar -czf "/backup/uploads.tar.gz" -C /uploads .

[[ -s "$BACKUP_DIR/db.sql.gz" ]] || { echo "Database backup is empty" >&2; exit 1; }
[[ -s "$BACKUP_DIR/uploads.tar.gz" ]] || { echo "Uploads backup is empty" >&2; exit 1; }

RETENTION="${BACKUP_RETENTION:-7}"
find "$ROOT_DIR/backups" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' \
  | sort -n | head -n -"$RETENTION" | cut -d' ' -f2- | xargs -r rm -rf

echo "Backup created at $BACKUP_DIR"
