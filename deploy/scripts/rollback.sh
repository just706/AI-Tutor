#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

[[ -f deploy/previous-version ]] || { echo "No previous version recorded" >&2; exit 1; }
PREVIOUS_TAG="$(tr -d '\r\n' < deploy/previous-version)"
[[ -n "$PREVIOUS_TAG" ]] || { echo "Previous version is empty" >&2; exit 1; }

CURRENT_TAG=""
if [[ -f deploy/current-version ]]; then
  CURRENT_TAG="$(tr -d '\r\n' < deploy/current-version)"
fi

IMAGE_TAG="$PREVIOUS_TAG" docker compose up -d --no-build --wait backend web

printf '%s\n' "$PREVIOUS_TAG" > deploy/current-version
if [[ -n "$CURRENT_TAG" ]]; then
  printf '%s\n' "$CURRENT_TAG" > deploy/previous-version
fi

echo "Rolled back application images to $PREVIOUS_TAG."
echo "Database schema and uploaded files were intentionally preserved."
