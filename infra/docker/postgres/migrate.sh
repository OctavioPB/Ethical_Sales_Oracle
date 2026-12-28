#!/usr/bin/env bash
# Applies schema changes to an existing database: every init script from 04 onwards.
# Those scripts must be idempotent, because each run applies all of them. Scripts
# 01-03 create the schema, demo data and the development analytics role; they are
# frozen, so put every later change in a new numbered file.
#
# Usage: DATABASE_URL=postgresql://... bash infra/docker/postgres/migrate.sh
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL}"
cd "$(dirname "$0")/init"

for file in [0-9][0-9]_*.sql; do
  if ((10#${file:0:2} >= 4)); then
    echo "Applying $file"
    psql -d "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -q -f "$file"
  fi
done
