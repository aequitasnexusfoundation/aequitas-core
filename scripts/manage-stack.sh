#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — GCP VM & Docker Stack Manager (QA & Prod)
#
# Usage:
#   bash scripts/manage-stack.sh <qa|prod> <status|start|stop|restart|logs> [--yes]
#
# Examples:
#   bash scripts/manage-stack.sh qa status
#   bash scripts/manage-stack.sh qa stop
#   bash scripts/manage-stack.sh qa start
#   bash scripts/manage-stack.sh prod status
#   bash scripts/manage-stack.sh prod logs
# ==============================================================================

set -euo pipefail

ENV_TARGET="${1:-}"
ACTION="${2:-}"
FORCE_YES="${3:-}"

case "${ENV_TARGET}" in
  qa)
    PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-qa}"
    VM_NAME="${VM_NAME:-anf-qa-node}"
    RPC_URL="https://rpc-qa.aequitasnexus.foundation"
    ;;
  prod)
    PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-prod}"
    VM_NAME="${VM_NAME:-anf-prod-node}"
    RPC_URL="https://rpc.aequitasnexus.foundation"
    ;;
  *)
    echo "Usage: $0 {qa|prod} {status|start|stop|restart|logs} [--yes]" >&2
    exit 1
    ;;
esac

ZONE="${GCP_ZONE:-us-east1-b}"
TARGET_DIR="/opt/anf-node"

vm_status() {
  gcloud compute instances describe "${VM_NAME}" \
    --zone="${ZONE}" --project="${PROJECT_ID}" \
    --format="value(status)"
}

case "${ACTION}" in
  status)
    STATUS="$(vm_status)"
    echo "=========================================================="
    echo " Foundation Stack Status (${ENV_TARGET^^} | ${PROJECT_ID})"
    echo " • VM (${VM_NAME}): ${STATUS}"
    echo "=========================================================="
    if [[ "${STATUS}" == "RUNNING" ]]; then
      gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
        cd ${TARGET_DIR} && sudo docker compose --env-file .env.prod ps
      "
      echo ""
      echo "• Live Chain:"
      curl -sS -H 'Content-Type: application/json' -d '{"id":1,"jsonrpc":"2.0","method":"system_chain","params":[]}' "${RPC_URL}" || echo "  (RPC unreachable)"
      echo ""
      echo "• Latest Block Header:"
      curl -sS -H 'Content-Type: application/json' -d '{"id":2,"jsonrpc":"2.0","method":"chain_getHeader","params":[]}' "${RPC_URL}" || echo "  (RPC unreachable)"
      echo ""
    fi
    ;;

  start)
    STATUS="$(vm_status)"
    if [[ "${STATUS}" == "RUNNING" ]]; then
      echo "VM ${VM_NAME} (${PROJECT_ID}) is already RUNNING. Ensuring Docker stack is up..."
    else
      echo "Starting VM ${VM_NAME} (${PROJECT_ID})..."
      gcloud compute instances start "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --quiet
      echo "Waiting 15s for VM boot & Docker auto-restart..."
      sleep 15
    fi
    gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
      cd ${TARGET_DIR} && sudo docker compose --env-file .env.prod up -d && sudo docker compose --env-file .env.prod ps
    "
    echo "✅ ${VM_NAME} (${ENV_TARGET^^}) is RUNNING."
    ;;

  stop)
    if [[ "${ENV_TARGET}" == "prod" && "${FORCE_YES}" != "--yes" ]]; then
      read -r -p "⚠️  Confirm stopping PRODUCTION Mainnet VM (${VM_NAME})? Type 'stop-prod': " CONFIRM
      if [[ "${CONFIRM}" != "stop-prod" ]]; then
        echo "Aborted."
        exit 0
      fi
    fi
    STATUS="$(vm_status)"
    if [[ "${STATUS}" == "TERMINATED" ]]; then
      echo "VM ${VM_NAME} (${PROJECT_ID}) is already STOPPED."
      exit 0
    fi
    echo "[1/2] Gracefully stopping Docker containers (flushing RocksDB & Postgres 16)..."
    gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
      cd ${TARGET_DIR} && sudo docker compose --env-file .env.prod stop
    " || true
    echo "[2/2] Stopping Compute Engine VM ${VM_NAME} (pausing compute billing)..."
    gcloud compute instances stop "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --quiet
    echo "✅ ${VM_NAME} (${ENV_TARGET^^}) is STOPPED."
    ;;

  restart)
    echo "Restarting Docker containers on ${VM_NAME} (${PROJECT_ID})..."
    gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
      cd ${TARGET_DIR} && sudo docker compose --env-file .env.prod restart && sudo docker compose --env-file .env.prod ps
    "
    echo "✅ Containers restarted cleanly."
    ;;

  logs)
    echo "Streaming logs from ${VM_NAME} (${PROJECT_ID}) — Ctrl+C to exit..."
    gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
      cd ${TARGET_DIR} && sudo docker compose --env-file .env.prod logs -f --tail=50
    "
    ;;

  *)
    echo "Usage: $0 {qa|prod} {status|start|stop|restart|logs} [--yes]" >&2
    exit 1
    ;;
esac
