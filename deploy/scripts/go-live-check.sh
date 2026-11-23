#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

require_env DOMAIN SERVER_PUBLIC_IP CERTBOT_EMAIL CORS_ALLOWED_ORIGINS \
  JWT_SECRET DEEPSEEK_API_KEY IMAGE_TAG MYSQL_ROOT_PASSWORD
require_command docker
require_command getent
require_command curl

DOMAIN_VALUE="$(env_value DOMAIN)"
PUBLIC_IP="$(env_value SERVER_PUBLIC_IP)"

RESOLVED="$(getent ahostsv4 "$DOMAIN_VALUE" 2>/dev/null | awk '{print $1}' | sort -u || true)"
if ! printf '%s\n' "$RESOLVED" | grep -qx "$PUBLIC_IP"; then
  echo "DNS check failed for $DOMAIN_VALUE. Expected $PUBLIC_IP, resolved:" >&2
  printf '%s\n' "$RESOLVED" >&2
  exit 1
fi

echo "Confirm the cloud security group allows TCP 80 and 443; smoke.sh verifies them after deployment."

docker compose version >/dev/null 2>&1 || { echo "docker compose is unavailable" >&2; exit 1; }

echo "Go-live prerequisites passed for $DOMAIN_VALUE ($PUBLIC_IP)."
