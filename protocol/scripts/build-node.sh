#!/usr/bin/env bash
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "Building solochain-node in protocol workspace..."
WASM_BUILD_RUSTFLAGS="-C link-arg=--import-undefined" cargo build --manifest-path "$DIR/Cargo.toml" -p solochain-template-node "$@"

mkdir -p "$DIR/bin"
if [ -f "$DIR/target/release/solochain-template-node" ]; then
    cp "$DIR/target/release/solochain-template-node" "$DIR/bin/solochain-node"
elif [ -f "$DIR/target/debug/solochain-template-node" ]; then
    cp "$DIR/target/debug/solochain-template-node" "$DIR/bin/solochain-node"
fi

echo "Node binary ready at $DIR/bin/solochain-node"
