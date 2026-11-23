#!/usr/bin/env bash

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"

cd "$ROOT_DIR"

ENV_FILE="$ROOT_DIR/.env"

env_value() {
  local key="$1"
  local value=""
  if [[ -f "$ENV_FILE" ]]; then
    value="$(awk -F= -v k="$key" '$1==k {sub(/^[^=]*=/, ""); print; exit}' "$ENV_FILE")"
  fi
  value="${value%$'\r'}"
  value="${value#\"}"
  value="${value%\"}"
  printf '%s' "$value"
}

require_env() {
  local key
  local value
  for key in "$@"; do
    value="$(env_value "$key")"
    if [[ -z "$value" || "$value" == REPLACE_ME* ]]; then
      echo "Missing or placeholder value for $key in .env" >&2
      exit 1
    fi
  done
}

sql_quote() {
  printf "'%s'" "${1//\'/\'\'}"
}

require_command() {
  local command_name="$1"
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Required command not found: $command_name" >&2
    exit 1
  fi
}

mysql_root() {
  local root_password
  root_password="$(env_value MYSQL_ROOT_PASSWORD)"
  MYSQL_PWD="$root_password" docker compose exec -T -e MYSQL_PWD="$root_password" db mysql -uroot "$@"
}

mysql_app() {
  local database
  local password
  database="$(env_value MYSQL_DATABASE)"
  password="$(env_value SPRING_DATASOURCE_PASSWORD)"
  MYSQL_PWD="$password" docker compose exec -T \
    -e MYSQL_PWD="$password" \
    -e APP_DATABASE="$database" \
    db mysql -u"$APP_USER" "$database" "$@"
}

APP_USER="$(env_value MYSQL_USER)"
