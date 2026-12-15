#!/usr/bin/env bash
set -euo pipefail

cd /app/apps/indexer

echo "[GraphQL Wrapper] Starting Subsquid GraphQL server on port ${GQL_PORT:-4350}..."
exec node node_modules/@subsquid/graphql-server/bin/run.js \
  --sql-statement-timeout 5000 \
  --max-root-fields 10 \
  --max-response-size 10000 \
  --max-request-size 64 \
  --dumb-cache in-memory \
  --dumb-cache-ttl 3000
