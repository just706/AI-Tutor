#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

require_env MYSQL_DATABASE MYSQL_USER MYSQL_ROOT_PASSWORD SPRING_DATASOURCE_PASSWORD
require_command sha256sum

ORDER_FILE="$ROOT_DIR/deploy/db/scripts.order"
[[ -f "$ORDER_FILE" ]] || { echo "Missing $ORDER_FILE" >&2; exit 1; }

mysql_app < "$ROOT_DIR/deploy/db/migration-ledger.sql"

while IFS= read -r script_path || [[ -n "$script_path" ]]; do
  [[ -z "$script_path" || "$script_path" == \#* ]] && continue
  [[ "$script_path" =~ ^[A-Za-z0-9_./-]+$ ]] || { echo "Unsafe script name: $script_path" >&2; exit 1; }

  script_file="$ROOT_DIR/$script_path"
  [[ -f "$script_file" ]] || { echo "Missing SQL script: $script_path" >&2; exit 1; }

  script_name="$(basename "$script_path")"
  checksum="$(sha256sum "$script_file" | awk '{print $1}')"
  name_sql="$(sql_quote "$script_name")"
  checksum_sql="$(sql_quote "$checksum")"

  existing="$(mysql_app -N -B -e "SELECT checksum FROM deployment_migration_ledger WHERE script_name=${name_sql};" </dev/null)"
  if [[ "$existing" == "$checksum" ]]; then
    echo "skip $script_name"
    continue
  fi
  if [[ -n "$existing" ]]; then
    echo "Checksum changed for already applied script: $script_name" >&2
    exit 1
  fi

  echo "apply $script_name"
  mysql_app < "$script_file"
  mysql_app -e "INSERT INTO deployment_migration_ledger(script_name, checksum, status, details) VALUES (${name_sql}, ${checksum_sql}, 'success', 'applied by migrate-db.sh');" </dev/null
done < "$ORDER_FILE"

echo "Database migration ledger is up to date."
