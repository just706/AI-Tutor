#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

require_env DOMAIN
require_command curl

DOMAIN_VALUE="$(env_value DOMAIN)"
BASE="https://${DOMAIN_VALUE}"

HTTP_CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "http://${DOMAIN_VALUE}/")"
if [[ "$HTTP_CODE" != "301" && "$HTTP_CODE" != "308" ]]; then
  echo "Expected HTTP redirect to HTTPS, got $HTTP_CODE" >&2
  exit 1
fi

curl -fsS --max-time 10 "$BASE/healthz" >/dev/null
curl -fsS --max-time 10 "$BASE/api/public/config" >/dev/null
curl -fsS --max-time 10 "$BASE/api/health" >/dev/null
curl -fsS --max-time 10 "$BASE/api/health/db" >/dev/null

curl -fsS --max-time 10 "$BASE/" >/dev/null
HEADERS="$(curl -fsSI --max-time 10 "$BASE/")"
if ! printf '%s' "$HEADERS" | grep -qi '^strict-transport-security:'; then
  echo "Missing Strict-Transport-Security header" >&2
  exit 1
fi

echo "HTTPS smoke checks passed for $BASE"
