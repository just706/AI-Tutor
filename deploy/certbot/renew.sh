#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

docker compose --profile certbot run --rm certbot renew \
  --webroot -w /var/www/certbot \
  --quiet

docker compose exec -T web nginx -s reload
