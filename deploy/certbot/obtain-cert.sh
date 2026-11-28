#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

env_value() {
  local key="$1"
  local value
  value="$(awk -F= -v k="$key" '$1==k {sub(/^[^=]*=/, ""); print; exit}' .env)"
  value="${value%$'\r'}"
  value="${value#\"}"
  value="${value%\"}"
  printf '%s' "$value"
}

DOMAIN="$(env_value DOMAIN)"
WWW_DOMAIN="$(env_value WWW_DOMAIN)"
EMAIL="$(env_value CERTBOT_EMAIL)"

if [[ -z "$DOMAIN" || -z "$EMAIL" ]]; then
  echo "DOMAIN and CERTBOT_EMAIL must be set in .env" >&2
  exit 1
fi
if [[ "$DOMAIN" == "example.com" || "$DOMAIN" == REPLACE_ME* ]]; then
  echo "Replace the placeholder DOMAIN in .env before requesting a certificate" >&2
  exit 1
fi

DOMAIN_ARGS=(-d "$DOMAIN")
if [[ -n "$WWW_DOMAIN" && "$WWW_DOMAIN" != "$DOMAIN" ]]; then
  DOMAIN_ARGS+=(-d "$WWW_DOMAIN")
fi

docker compose --profile certbot run --rm certbot certonly \
  --webroot -w /var/www/certbot \
  --email "$EMAIL" \
  --agree-tos \
  --no-eff-email \
  --rsa-key-size 4096 \
  "${DOMAIN_ARGS[@]}"

docker compose restart web
