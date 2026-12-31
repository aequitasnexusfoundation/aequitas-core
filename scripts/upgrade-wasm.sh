#!/usr/bin/env bash
set -euo pipefail

# Zero-State-Loss Forkless Runtime WASM Upgrade Script for Foundation Solochain
# Required env vars:
#   SUDO_URI   — Authorized Foundation upgrade signer URI / mnemonic
#   RPC_URL    — Target WebSocket RPC (default: wss://rpc.aequitasnexus.foundation)
# Optional VM backup env vars (if backing up GCP VM disk prior to upgrade):
#   GCP_PROJECT_ID, VM_NAME, ZONE

: "${SUDO_URI:?ERROR: SUDO_URI must be set (never hardcode keys in scripts)}"
RPC_URL="${RPC_URL:-wss://rpc.aequitasnexus.foundation}"
HTTP_RPC_URL="${HTTP_RPC_URL:-https://rpc.aequitasnexus.foundation}"

echo "=========================================================="
echo " Aequitas Nexus Foundation — Forkless Runtime WASM Upgrade"
echo " Target RPC : ${RPC_URL}"
echo "=========================================================="

if [[ -n "${GCP_PROJECT_ID:-}" && -n "${VM_NAME:-}" ]]; then
  ZONE="${ZONE:-us-east1-b}"
  echo "[1/4] Backing up /var/lib/hao-chain (excluding validator keystore) on ${VM_NAME} (${GCP_PROJECT_ID})..."
  gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${GCP_PROJECT_ID}" --tunnel-through-iap --quiet --command="
    sudo mkdir -p /var/backups/hao-chain
    sudo chmod 700 /var/backups/hao-chain
    BACKUP_FILE=/var/backups/hao-chain/hao-chain-\$(date +%Y%m%d-%H%M%S).tar.gz
    sudo tar --warning=no-file-changed --exclude='*/keystore' --exclude='*/keystore/*' -czf \"\${BACKUP_FILE}\" -C /var/lib hao-chain || [ \$? -eq 1 ]
    sudo chmod 600 \"\${BACKUP_FILE}\"
    ls -1t /var/backups/hao-chain/hao-chain-*.tar.gz | tail -n +6 | xargs -r sudo rm -f
  "
else
  echo "[1/4] Skipping VM disk backup (set GCP_PROJECT_ID and VM_NAME to enable)."
fi

echo "[2/4] Compiling release runtime WASM (solochain-template-runtime)..."
cargo build --manifest-path protocol/Cargo.toml --release -p solochain-template-runtime

echo "[3/4] Submitting forkless setCode upgrade to ${RPC_URL}..."
pnpm --filter @aequitas-nexus-foundation/sdk exec tsx ../../protocol/scripts/upgrade-runtime-wasm.ts \
  --release \
  --rpc="${RPC_URL}"

echo "[4/4] Verifying updated on-chain runtime version..."
sleep 6
curl -sS -H 'Content-Type: application/json' \
  -d '{"id":1,"jsonrpc":"2.0","method":"state_getRuntimeVersion","params":[]}' \
  "${HTTP_RPC_URL}"
echo ""
echo "Forkless runtime upgrade complete."
