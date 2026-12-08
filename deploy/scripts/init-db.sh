#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

require_env MYSQL_DATABASE MYSQL_USER MYSQL_PASSWORD MYSQL_ROOT_PASSWORD

DATABASE_NAME="$(env_value MYSQL_DATABASE)"
[[ "$DATABASE_NAME" =~ ^[A-Za-z0-9_]+$ ]] || { echo "Invalid database name" >&2; exit 1; }
DATABASE_SQL="\`$DATABASE_NAME\`"
USER_SQL="$(sql_quote "$(env_value MYSQL_USER)")"
PASSWORD_SQL="$(sql_quote "$(env_value MYSQL_PASSWORD)")"

cat <<SQL | mysql_root
CREATE DATABASE IF NOT EXISTS ${DATABASE_SQL} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS ${USER_SQL}@'%' IDENTIFIED BY ${PASSWORD_SQL};
ALTER USER ${USER_SQL}@'%' IDENTIFIED BY ${PASSWORD_SQL};
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON ${DATABASE_SQL}.* TO ${USER_SQL}@'%';
FLUSH PRIVILEGES;
SQL

echo "Database and least-privilege application user are ready."
