#!/usr/bin/env bash
set -e

cd /app/apps/indexer
export NODE_TLS_REJECT_UNAUTHORIZED=0
exec node node_modules/@subsquid/graphql-server/bin/run.js \
  --sql-statement-timeout 5000 \
  --max-root-fields 10 \
  --max-response-size 10000 \
  --max-request-size 64 \
  --dumb-cache in-memory \
  --dumb-cache-ttl 3000
