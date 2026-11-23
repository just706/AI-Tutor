#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${DOMAIN:-}"
if [[ -z "$DOMAIN" ]]; then
  echo "DOMAIN is required" >&2
  exit 1
fi

CERT_FILE="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"
if [[ -f "$CERT_FILE" ]]; then
  envsubst '${DOMAIN}' < /etc/nginx/templates/default.conf.template > /etc/nginx/conf.d/default.conf
else
  cp /etc/nginx/templates/bootstrap.conf.template /etc/nginx/conf.d/default.conf
  echo "Certificate for ${DOMAIN} not found; using bootstrap ACME configuration"
fi

nginx -t
exec "$@"
