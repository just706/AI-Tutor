#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

require_env APP_ENV DOMAIN CORS_ALLOWED_ORIGINS IMAGE_TAG \
  MYSQL_DATABASE MYSQL_USER MYSQL_PASSWORD MYSQL_ROOT_PASSWORD \
  SPRING_DATASOURCE_PASSWORD JWT_SECRET DEEPSEEK_API_KEY

docker compose config --quiet
./deploy/scripts/init-db.sh
./deploy/scripts/migrate-db.sh
docker compose build backend web
docker compose up -d --wait db backend web

if [[ -f deploy/current-version ]]; then
  cp deploy/current-version deploy/previous-version
fi
printf '%s\n' "$(env_value IMAGE_TAG)" > deploy/current-version

echo "Deployment completed with image tag $(env_value IMAGE_TAG)."
