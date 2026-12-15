#!/usr/bin/env bash
set -euo pipefail

cd /app/apps/indexer

TARGET_RPC="${RPC_ENDPOINT:-http://solochain-node:9944}"
HEALTH_URL="${TARGET_RPC/ws:\/\//http:\/\/}"
HEALTH_URL="${HEALTH_URL/wss:\/\//https:\/\/}"

echo "[Processor Wrapper] Waiting for Solochain RPC endpoint on ${HEALTH_URL}..."
RETRIES=0
MAX_RETRIES=60

until curl -s -X POST "${HEALTH_URL}" -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","method":"system_health","params":[],"id":1}' >/dev/null 2>&1; do
    sleep 1
    RETRIES=$((RETRIES + 1))
    if [ "$RETRIES" -gt "$MAX_RETRIES" ]; then
        echo "[Processor Wrapper] Timed out waiting for Solochain node RPC (${HEALTH_URL})." >&2
        exit 1
    fi
done

echo "[Processor Wrapper] Applying Subsquid TypeORM database migrations..."
node node_modules/@subsquid/typeorm-migration/bin/squid-typeorm-migration-apply

echo "[Processor Wrapper] Starting Subsquid Processor..."
exec node --dns-result-order=ipv4first lib/main.js
