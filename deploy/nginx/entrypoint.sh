#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${DOMAIN:-}"
DEPLOY_MODE="${DEPLOY_MODE:-https}"
if [[ -z "$DOMAIN" ]]; then
  echo "DOMAIN is required" >&2
  exit 1
fi

if [[ "$DEPLOY_MODE" == "local" ]]; then
  cp /etc/nginx/templates/local.conf.template /etc/nginx/conf.d/default.conf
  echo "Using local HTTP configuration; do not expose this mode publicly"
else
  CERT_FILE="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"
  if [[ -f "$CERT_FILE" ]]; then
    envsubst '${DOMAIN} ${WWW_DOMAIN}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf
  else
    cp /etc/nginx/templates/bootstrap.conf.template /etc/nginx/conf.d/default.conf
    echo "Certificate for ${DOMAIN} not found; using bootstrap ACME configuration"
  fi
fi

nginx -t
exec "$@"
