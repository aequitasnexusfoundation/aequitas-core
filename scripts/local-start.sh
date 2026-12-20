#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — Local Dev Stack Starter
# Starts: Solochain Node (:9944) + Subsquid Processor + GraphQL (:4350) + Civic Explorer (:3001)
# Usage: pnpm local-start [start-node args, e.g. --clean]
# ==============================================================================

set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$DIR"

BOLD='\033[1m'
CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
NC='\033[0m'

echo -e "${BOLD}${CYAN}================================================================${NC}"
echo -e "${BOLD}${CYAN}   Aequitas Nexus Foundation — Local Dev Stack Starter          ${NC}"
echo -e "${BOLD}${CYAN}================================================================${NC}"

NODE_PID=""
PROCESSOR_PID=""
GQL_PID=""
EXPLORER_PID=""

cleanup() {
    trap - SIGINT SIGTERM EXIT
    echo -e "\n${BOLD}${YELLOW}Stopping local Foundation dev stack...${NC}"

    if [ -n "$EXPLORER_PID" ]; then
        pkill -P "$EXPLORER_PID" 2>/dev/null || true
        kill -TERM "$EXPLORER_PID" 2>/dev/null || true
    fi

    if [ -n "$GQL_PID" ]; then
        pkill -P "$GQL_PID" 2>/dev/null || true
        kill -TERM "$GQL_PID" 2>/dev/null || true
    fi

    if [ -n "$PROCESSOR_PID" ]; then
        pkill -P "$PROCESSOR_PID" 2>/dev/null || true
        kill -TERM "$PROCESSOR_PID" 2>/dev/null || true
    fi

    if [ -n "$NODE_PID" ] && kill -0 "$NODE_PID" 2>/dev/null; then
        kill -TERM "$NODE_PID" 2>/dev/null || true
    fi

    kill $(jobs -p) 2>/dev/null || true
    pkill -P $$ 2>/dev/null || true

    fuser -k 3001/tcp 2>/dev/null || true
    fuser -k 4350/tcp 2>/dev/null || true
    fuser -k 9944/tcp 2>/dev/null || true

    echo -e "${BOLD}${GREEN}All local Foundation dev processes stopped cleanly.${NC}"
    exit 0
}

trap cleanup SIGINT SIGTERM EXIT

# 0. Check indexer .env exists
if [ ! -f "$DIR/apps/indexer/.env" ]; then
    echo -e "${YELLOW}Note: apps/indexer/.env not found. Copy apps/indexer/.env.example and set DB_URL for local indexing.${NC}"
fi

# 1. Free ports if already occupied
check_port() {
    local port=$1
    local name=$2
    if lsof -Pi :"$port" -sTCP:LISTEN -t >/dev/null 2>&1; then
        echo -e "${YELLOW}Port $port ($name) is occupied — terminating existing process...${NC}"
        fuser -k "$port"/tcp 2>/dev/null || true
        sleep 1
    fi
}

check_port 9944 "Solochain Node"
check_port 4350 "Subsquid GraphQL"
check_port 3001 "Civic Explorer"

# 2. Ensure indexer is built
if [ ! -f "$DIR/apps/indexer/lib/main.js" ]; then
    echo -e "${BLUE}Building Subsquid Indexer (@dao4hoa/indexer)...${NC}"
    pnpm --filter @dao4hoa/indexer build
fi

# 3. Start Solochain Node
echo -e "\n${BOLD}${PURPLE}[1/4] Starting Substrate Solochain Node...${NC}"
bash "$DIR/protocol/scripts/start-node.sh" "$@" &
NODE_PID=$!

echo -e "   Waiting for Solochain RPC on http://127.0.0.1:9944..."
RETRIES=0
NODE_READY=false
while [ $RETRIES -lt 30 ]; do
    if curl -s -X POST http://127.0.0.1:9944 -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","method":"system_health","params":[],"id":1}' >/dev/null 2>&1; then
        NODE_READY=true
        break
    fi
    sleep 1
    RETRIES=$((RETRIES + 1))
    echo -n "."
done
echo ""

if [ "$NODE_READY" = false ]; then
    echo -e "${RED}Solochain node failed to become healthy within 30s.${NC}"
    exit 1
fi
echo -e "${GREEN}   ✓ Solochain node healthy (PID: $NODE_PID)${NC}"

# 4. Start Subsquid Processor
echo -e "\n${BOLD}${PURPLE}[2/4] Starting Subsquid Processor...${NC}"
bash "$DIR/apps/indexer/scripts/run-processor-watch.sh" &
PROCESSOR_PID=$!
echo -e "${GREEN}   ✓ Subsquid Processor running (PID: $PROCESSOR_PID | log: apps/indexer/processor.log)${NC}"

# 5. Start Subsquid GraphQL Server
echo -e "\n${BOLD}${PURPLE}[3/4] Starting Subsquid GraphQL Server...${NC}"
bash "$DIR/apps/indexer/scripts/run-graphql-watch.sh" &
GQL_PID=$!
echo -e "   Waiting for GraphQL API on http://localhost:4350/graphql..."

GQL_RETRIES=0
GQL_READY=false
while [ $GQL_RETRIES -lt 20 ]; do
    if curl -s -X POST http://localhost:4350/graphql -H "Content-Type: application/json" -d '{"query":"{ __typename }"}' | grep -q "Query" 2>/dev/null; then
        GQL_READY=true
        break
    fi
    sleep 1
    GQL_RETRIES=$((GQL_RETRIES + 1))
    echo -n "."
done
echo ""

if [ "$GQL_READY" = true ]; then
    echo -e "${GREEN}   ✓ Subsquid GraphQL API ready (PID: $GQL_PID)${NC}"
else
    echo -e "${YELLOW}   GraphQL API still starting in background (PID: $GQL_PID | log: apps/indexer/graphql.log)${NC}"
fi

# 6. Start Civic Chain Explorer
echo -e "\n${BOLD}${PURPLE}[4/4] Starting Civic Chain Explorer...${NC}"
POLKADOT_RPC_URL="ws://127.0.0.1:9944" \
INDEXER_GRAPHQL_URL="http://127.0.0.1:4350/graphql" \
pnpm explorer:dev > "$DIR/apps/explorer/explorer.log" 2>&1 &
EXPLORER_PID=$!
echo -e "   Waiting for Civic Explorer on http://localhost:3001..."

EXP_RETRIES=0
EXP_READY=false
while [ $EXP_RETRIES -lt 25 ]; do
    if curl -s -o /dev/null --max-time 2 http://127.0.0.1:3001/ 2>/dev/null; then
        EXP_READY=true
        break
    fi
    sleep 1
    EXP_RETRIES=$((EXP_RETRIES + 1))
    echo -n "."
done
echo ""

if [ "$EXP_READY" = true ]; then
    echo -e "${GREEN}   ✓ Civic Explorer ready (PID: $EXPLORER_PID | log: apps/explorer/explorer.log)${NC}"
else
    echo -e "${YELLOW}   Civic Explorer still starting in background (PID: $EXPLORER_PID | log: apps/explorer/explorer.log)${NC}"
fi

echo -e "\n${BOLD}${GREEN}================================================================${NC}"
echo -e "${BOLD}${GREEN}   Foundation Local Dev Stack is LIVE!                          ${NC}"
echo -e "${BOLD}${GREEN}================================================================${NC}"
echo -e "  • ${BOLD}Solochain Node RPC/WS:${NC}   ws://127.0.0.1:9944"
echo -e "  • ${BOLD}Subsquid GraphQL API:${NC}    http://localhost:4350/graphql"
echo -e "  • ${BOLD}Civic Chain Explorer:${NC}    http://localhost:3001"
echo -e "  • ${BOLD}Iris Portal (dao4hoa):${NC}   pnpm dev  (http://localhost:3000)"
echo -e "${BOLD}${GREEN}================================================================${NC}"
echo -e "${CYAN}Press ${BOLD}Ctrl+C${NC}${CYAN} to stop all services cleanly.${NC}\n"

wait -n "$NODE_PID" "$PROCESSOR_PID" "$GQL_PID" "$EXPLORER_PID" 2>/dev/null || wait
