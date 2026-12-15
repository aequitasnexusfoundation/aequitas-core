#!/usr/bin/env bash

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$DIR"

LOG_FILE="$DIR/graphql.log"

echo "[$(date -u +'%Y-%m-%dT%H:%M:%SZ')] Starting Subsquid GraphQL Server Auto-Recovery Watcher..." | tee -a "$LOG_FILE"
echo "Persistent GraphQL logs: $LOG_FILE"

cleanup() {
    echo -e "\nStopping Subsquid GraphQL server watcher..."
    pkill -P $$ 2>/dev/null || true
    exit 0
}
trap cleanup SIGINT SIGTERM EXIT

while true; do
    echo "[$(date -u +'%Y-%m-%dT%H:%M:%SZ')] Starting Subsquid GraphQL Server..." >> "$LOG_FILE"
    NODE_TLS_REJECT_UNAUTHORIZED=0 ./node_modules/.bin/squid-graphql-server \
        --sql-statement-timeout 5000 \
        --max-root-fields 10 \
        --max-response-size 1000 \
        --max-request-size 64 \
        --dumb-cache in-memory \
        --dumb-cache-ttl 3000 2>&1 | tee -a "$LOG_FILE"
    EXIT_CODE=${PIPESTATUS[0]}
    echo "[$(date -u +'%Y-%m-%dT%H:%M:%SZ')] Subsquid GraphQL Server exited with code $EXIT_CODE. Auto-recovering in 3s..." | tee -a "$LOG_FILE"
    sleep 3
done
