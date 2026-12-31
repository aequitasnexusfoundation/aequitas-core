#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — Deploy Dedicated Private Validator VM
# Deploys anf-solochain-node in private validator-only mode (no public IP,
# no external RPC, VPC-internal P2P on TCP 30333).
#
# Usage:
#   bash scripts/deploy-validator.sh prod [tag]
# ==============================================================================

set -euo pipefail

ENV_TARGET="${1:-prod}"
TAG="${2:-v1.1.0}"

case "${ENV_TARGET}" in
  prod)
    PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-prod}"
    VM_NAME="${GCP_VALIDATOR_VM_NAME:-anf-prod-validator}"
    ;;
  qa)
    PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-qa}"
    VM_NAME="${GCP_VALIDATOR_VM_NAME:-anf-qa-validator}"
    ;;
  *)
    echo "Usage: $0 {prod|qa} [tag]" >&2
    exit 1
    ;;
esac

ZONE="${GCP_ZONE:-us-east1-b}"
REGION="${GCP_REGION:-us-east1}"
GAR_REPO="${GAR_REPOSITORY:-anf-registry}"
ARTIFACT_PREFIX="${REGION}-docker.pkg.dev/${PROJECT_ID}/${GAR_REPO}"
TARGET_DIR="/opt/anf-validator"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "=========================================================================="
echo " Deploying Private Foundation Validator (${ENV_TARGET^^})"
echo " • GCP Project : ${PROJECT_ID}"
echo " • VM / Zone   : ${VM_NAME} (${ZONE})"
echo " • Image Tag   : ${TAG}"
echo "=========================================================================="

echo "[1/4] Preparing ${TARGET_DIR} and non-root chain ownership (UID 10001)..."
gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  sudo mkdir -p ${TARGET_DIR} /var/lib/hao-chain/chain
  sudo chown -R 10001:10001 /var/lib/hao-chain/chain
  sudo chmod 750 /var/lib/hao-chain/chain
"

echo "[2/4] Uploading docker-compose.validator.yml..."
gcloud compute scp "${REPO_ROOT}/docker/docker-compose.validator.yml" "${VM_NAME}:/tmp/docker-compose.yml" \
  --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet
gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  sudo mv /tmp/docker-compose.yml ${TARGET_DIR}/docker-compose.yml
  sudo chmod 644 ${TARGET_DIR}/docker-compose.yml
"

echo "[3/4] Writing ${TARGET_DIR}/.env.validator..."
gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  printf 'ARTIFACT_REGISTRY_PREFIX=%s\nTAG=%s\n' '${ARTIFACT_PREFIX}' '${TAG}' | sudo tee ${TARGET_DIR}/.env.validator >/dev/null
  sudo chmod 600 ${TARGET_DIR}/.env.validator
"

echo "[4/4] Pulling image & starting private validator..."
gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  sudo gcloud auth configure-docker ${REGION}-docker.pkg.dev --quiet
  cd ${TARGET_DIR}
  sudo docker compose --env-file .env.validator -f docker-compose.yml pull
  sudo docker compose --env-file .env.validator -f docker-compose.yml up -d
  sleep 6
  sudo docker ps --format 'table {{.Names}}\t{{.Status}}'
  echo -n 'Internal IP: '
  hostname -I | awk '{print \$1}'
  sudo docker logs anf-validator 2>&1 | grep -oE 'Local node identity is: [A-Za-z0-9]+' | head -n 1 || true
"
