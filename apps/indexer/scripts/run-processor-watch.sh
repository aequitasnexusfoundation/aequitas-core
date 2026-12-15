#!/usr/bin/env bash

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$DIR"

LOG_FILE="$DIR/processor.log"

echo "[$(date -u +'%Y-%m-%dT%H:%M:%SZ')] Starting Subsquid Processor Auto-Recovery Watcher..." | tee -a "$LOG_FILE"
echo "Persistent processor logs: $LOG_FILE"

cleanup() {
    echo -e "\nStopping Subsquid Processor watcher..."
    pkill -P $$ 2>/dev/null || true
    exit 0
}
trap cleanup SIGINT SIGTERM EXIT

while true; do
    echo "[$(date -u +'%Y-%m-%dT%H:%M:%SZ')] Starting Subsquid Processor..." >> "$LOG_FILE"
    NODE_TLS_REJECT_UNAUTHORIZED=0 node --dns-result-order=ipv4first --require=dotenv/config lib/main.js 2>&1 | tee -a "$LOG_FILE"
    EXIT_CODE=${PIPESTATUS[0]}
    echo "[$(date -u +'%Y-%m-%dT%H:%M:%SZ')] Subsquid Processor exited with code $EXIT_CODE. Auto-recovering in 3s..." | tee -a "$LOG_FILE"
    sleep 3
done
