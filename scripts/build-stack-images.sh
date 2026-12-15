#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — Build & Push Decoupled Stack Images
# Builds anf-solochain-node and anf-subsquid-indexer and pushes to Foundation GAR.
#
# Usage:
#   bash scripts/build-stack-images.sh qa   [tag] [--indexer-only]
#   bash scripts/build-stack-images.sh prod [tag] [--indexer-only]
# ==============================================================================

set -euo pipefail

ENV_TARGET="${1:-}"
TAG="${2:-v1.0.0}"
INDEXER_ONLY=false
for arg in "$@"; do
  if [[ "$arg" == "--indexer-only" ]]; then
    INDEXER_ONLY=true
  fi
done

case "${ENV_TARGET}" in
  qa)   PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-qa}" ;;
  prod) PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-prod}" ;;
  *)
    echo "Usage: $0 {qa|prod} [tag] [--indexer-only]" >&2
    exit 1
    ;;
esac

REGION="${GCP_REGION:-us-east1}"
REPO="${GAR_REPOSITORY:-anf-registry}"
PREFIX="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

echo "=========================================================================="
echo " Building Foundation Stack Images (${ENV_TARGET^^} | Tag: ${TAG})"
echo " • Registry: ${PREFIX}"
echo "=========================================================================="

gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet

if [[ "${INDEXER_ONLY}" == false ]]; then
  if [[ ! -f "protocol/bin/solochain-node" ]]; then
    echo "[1/2] Compiling release solochain-node binary..."
    bash protocol/scripts/build-node.sh --release
  fi
  echo "[1/2] Building & pushing ${PREFIX}/anf-solochain-node:${TAG}..."
  docker build -f docker/Dockerfile.solochain -t "${PREFIX}/anf-solochain-node:${TAG}" .
  docker push "${PREFIX}/anf-solochain-node:${TAG}"
fi

echo "[2/2] Building & pushing ${PREFIX}/anf-subsquid-indexer:${TAG}..."
docker build -f docker/Dockerfile.indexer -t "${PREFIX}/anf-subsquid-indexer:${TAG}" .
docker push "${PREFIX}/anf-subsquid-indexer:${TAG}"

echo "✅ Images pushed cleanly to ${PREFIX} (tag: ${TAG})."
