#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BIN="$DIR/bin/solochain-node"

if [ -f "$DIR/target/debug/solochain-template-node" ]; then
    BIN="$DIR/target/debug/solochain-template-node"
elif [ -f "$DIR/target/release/solochain-template-node" ]; then
    BIN="$DIR/target/release/solochain-template-node"
elif [ ! -f "$BIN" ]; then
    if [ -f "/home/barry/software/polkadot/polkadot-sdk/target/debug/solochain-template-node" ]; then
        mkdir -p "$DIR/bin"
        cp /home/barry/software/polkadot/polkadot-sdk/target/debug/solochain-template-node "$BIN"
    else
        echo "Error: Node binary not found. Build it using:"
        echo "  bash protocol/scripts/build-node.sh"
        exit 1
    fi
fi

CLEAN=false
for arg in "$@"; do
    if [ "$arg" == "--clean" ] || [ "$arg" == "clean" ]; then
        CLEAN=true
    fi
done

CHAIN_DATA_DIR="$DIR/.chain-data"

if [ "$CLEAN" = true ]; then
    echo "Cleaning chain database at $CHAIN_DATA_DIR..."
    rm -rf "$CHAIN_DATA_DIR"
fi

mkdir -p "$CHAIN_DATA_DIR"

echo "Starting Polkadot Runtime Node with HaoRegistry, HaoCredentials, HaoReferenda & HaoAuditRecords pallets on ws://127.0.0.1:9944 using $BIN (persisting in $CHAIN_DATA_DIR) ..."
exec "$BIN" --dev --base-path "$CHAIN_DATA_DIR" --rpc-port 9944 --rpc-cors all

