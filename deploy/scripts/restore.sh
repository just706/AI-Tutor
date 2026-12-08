#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

BACKUP_DIR="${1:-}"
if [[ -z "$BACKUP_DIR" ]]; then
  echo "Usage: restore.sh <backup-dir>" >&2
  exit 1
fi
[[ -f "$BACKUP_DIR/db.sql.gz" ]] || { echo "Missing db.sql.gz" >&2; exit 1; }
[[ -f "$BACKUP_DIR/uploads.tar.gz" ]] || { echo "Missing uploads.tar.gz" >&2; exit 1; }

require_env MYSQL_ROOT_PASSWORD

RESTORE_DB="${RESTORE_DB:-ai_tutor_restore}"
RESTORE_UPLOADS_DIR="${RESTORE_UPLOADS_DIR:-$ROOT_DIR/restore-uploads/$(date +%Y%m%d_%H%M%S)}"
mkdir -p "$RESTORE_UPLOADS_DIR"

DB_SQL="$(sql_quote "$RESTORE_DB")"
[[ "$RESTORE_DB" =~ ^[A-Za-z0-9_]+$ ]] || { echo "Invalid restore database name" >&2; exit 1; }
DB_IDENTIFIER="\`$RESTORE_DB\`"
printf 'CREATE DATABASE IF NOT EXISTS %s CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n' "$DB_IDENTIFIER" | mysql_root

gunzip -c "$BACKUP_DIR/db.sql.gz" | mysql_root "$RESTORE_DB"

BACKUP_ABS="$(cd "$BACKUP_DIR" && pwd)"
RESTORE_ABS="$(cd "$RESTORE_UPLOADS_DIR" && pwd)"
docker run --rm \
  -v "$BACKUP_ABS:/backup:ro" \
  -v "$RESTORE_ABS:/restore" \
  busybox:1.36 \
  tar -xzf "/backup/uploads.tar.gz" -C /restore

TABLE_COUNT="$(mysql_root -N -B -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=${DB_SQL};")"
if [[ "$TABLE_COUNT" -lt 1 ]]; then
  echo "Restore validation failed: no tables found in $RESTORE_DB" >&2
  exit 1
fi

echo "Restored into independent database $RESTORE_DB and $RESTORE_UPLOADS_DIR"
echo "Do not point production services at this restore target."
