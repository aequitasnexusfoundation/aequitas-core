#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — On-Demand QA VM Helper
# Starts, stops, or checks status of anf-qa-node outside scheduled hours.
#
# Usage:
#   bash scripts/qa-vm.sh start
#   bash scripts/qa-vm.sh stop
#   bash scripts/qa-vm.sh status
# ==============================================================================

set -euo pipefail

ACTION="${1:-status}"
PROJECT_ID="${GCP_QA_PROJECT_ID:-anf-ledger-qa}"
VM_NAME="${GCP_QA_VM_NAME:-anf-qa-node}"
ZONE="${GCP_ZONE:-us-east1-b}"
ACCOUNT="${GCP_ACCOUNT:-bgleadall@aequitasnexus.foundation}"

case "${ACTION}" in
  start)
    echo "Starting ${VM_NAME} (${PROJECT_ID})..."
    gcloud compute instances start "${VM_NAME}" \
      --project="${PROJECT_ID}" --zone="${ZONE}" --account="${ACCOUNT}" --quiet
    ;;
  stop)
    echo "Stopping ${VM_NAME} (${PROJECT_ID})..."
    gcloud compute instances stop "${VM_NAME}" \
      --project="${PROJECT_ID}" --zone="${ZONE}" --account="${ACCOUNT}" --quiet
    ;;
  status)
    gcloud compute instances describe "${VM_NAME}" \
      --project="${PROJECT_ID}" --zone="${ZONE}" --account="${ACCOUNT}" --quiet \
      --format="table(name,zone.basename(),machineType.basename(),status,networkInterfaces[0].accessConfigs[0].natIP)"
    ;;
  *)
    echo "Usage: $0 {start|stop|status}" >&2
    exit 1
    ;;
esac
