#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — GCP Project Bootstrap & Terraform Provisioner
#
# Creates a dedicated Foundation GCP project (e.g. anf-ledger-qa or anf-ledger-prod),
# links the Foundation billing account, initializes initial Secret Manager values,
# and applies infra/terraform/ (VM, protected disk, daily snapshots, Artifact Registry,
# WIF for GitHub Actions, and least-privilege Service Accounts).
#
# Usage:
#   BILLING_ACCOUNT_ID="XXXXXX-XXXXXX-XXXXXX" bash scripts/bootstrap-gcp-project.sh qa
#   BILLING_ACCOUNT_ID="XXXXXX-XXXXXX-XXXXXX" bash scripts/bootstrap-gcp-project.sh prod
#
# Optional overrides:
#   GCP_PROJECT_ID   (default: anf-ledger-qa or anf-ledger-prod)
#   GCP_ORG_ID       (optional GCP Organization ID if using Cloud Identity)
# ==============================================================================

set -euo pipefail

ENV_TARGET="${1:-}"
if [[ "${ENV_TARGET}" != "qa" && "${ENV_TARGET}" != "prod" ]]; then
  echo "Usage: BILLING_ACCOUNT_ID=XXXXXX-XXXXXX-XXXXXX $0 {qa|prod}" >&2
  exit 1
fi

: "${BILLING_ACCOUNT_ID:?ERROR: Set BILLING_ACCOUNT_ID (find via: gcloud billing accounts list)}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
TF_DIR="${REPO_ROOT}/infra/terraform"

if [[ "${ENV_TARGET}" == "prod" ]]; then
  PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-prod}"
  PROJECT_NAME="ANF Ledger Prod"
  RPC_URL="wss://rpc.aequitasnexus.foundation"
  EXAMPLE_TFVARS="envs/prod.tfvars.example"
  TARGET_TFVARS="envs/prod.tfvars"
else
  PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-qa}"
  PROJECT_NAME="ANF Ledger QA"
  RPC_URL="wss://rpc-qa.aequitasnexus.foundation"
  EXAMPLE_TFVARS="envs/qa.tfvars.example"
  TARGET_TFVARS="envs/qa.tfvars"
fi

echo "=========================================================================="
echo " Bootstrapping Foundation GCP Project (${ENV_TARGET^^})"
echo " • Project ID: ${PROJECT_ID}"
echo " • Billing ID: ${BILLING_ACCOUNT_ID}"
echo " • RPC Target: ${RPC_URL}"
echo "=========================================================================="

# 1. Create GCP Project if it does not already exist
if gcloud projects describe "${PROJECT_ID}" >/dev/null 2>&1; then
  echo "[1/5] Project ${PROJECT_ID} already exists — skipping creation."
else
  echo "[1/5] Creating GCP project ${PROJECT_ID}..."
  if [[ -n "${GCP_ORG_ID:-}" ]]; then
    gcloud projects create "${PROJECT_ID}" --name="${PROJECT_NAME}" --organization="${GCP_ORG_ID}"
  else
    gcloud projects create "${PROJECT_ID}" --name="${PROJECT_NAME}"
  fi
fi

# 2. Link Foundation Billing Account
echo "[2/5] Linking billing account ${BILLING_ACCOUNT_ID}..."
gcloud billing projects link "${PROJECT_ID}" --billing-account="${BILLING_ACCOUNT_ID}"

# Enable Service Usage & Cloud Resource Manager so Terraform can enable remaining APIs
gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com \
  --project="${PROJECT_ID}"

# 3. Prepare local gitignored tfvars file
echo "[3/5] Preparing ${TARGET_TFVARS}..."
if [[ ! -f "${TF_DIR}/${TARGET_TFVARS}" ]]; then
  cp "${TF_DIR}/${EXAMPLE_TFVARS}" "${TF_DIR}/${TARGET_TFVARS}"
  sed -i "s|^project_id .*|project_id              = \"${PROJECT_ID}\"|" "${TF_DIR}/${TARGET_TFVARS}"
fi

# 4. Run Terraform init + workspace + apply
echo "[4/5] Provisioning Foundation infrastructure with Terraform..."
(
  cd "${TF_DIR}"
  terraform init -upgrade
  terraform workspace select "${ENV_TARGET}" 2>/dev/null || terraform workspace new "${ENV_TARGET}"
  terraform apply -var-file="${TARGET_TFVARS}"
)

# 5. Seed Secret Manager initial versions if no version exists yet
echo "[5/5] Seeding GCP Secret Manager initial secret versions (if empty)..."
if ! gcloud secrets versions list anf-polkadot-rpc-url --project="${PROJECT_ID}" --format="value(name)" | grep -q .; then
  printf '%s' "${RPC_URL}" | gcloud secrets versions add anf-polkadot-rpc-url --project="${PROJECT_ID}" --data-file=-
  echo "  ✓ Seeded anf-polkadot-rpc-url = ${RPC_URL}"
fi

if ! gcloud secrets versions list anf-indexer-secret --project="${PROJECT_ID}" --format="value(name)" | grep -q .; then
  GENERATED_SECRET="anf_idx_$(openssl rand -hex 24)"
  printf '%s' "${GENERATED_SECRET}" | gcloud secrets versions add anf-indexer-secret --project="${PROJECT_ID}" --data-file=-
  echo "  ✓ Generated & stored random 192-bit anf-indexer-secret in Secret Manager (never printed to logs)."
fi

if ! gcloud secrets versions list anf-explorer-origin-secret --project="${PROJECT_ID}" --format="value(name)" | grep -q .; then
  GENERATED_ORIGIN_SECRET="anf_exp_$(openssl rand -hex 24)"
  printf '%s' "${GENERATED_ORIGIN_SECRET}" | gcloud secrets versions add anf-explorer-origin-secret --project="${PROJECT_ID}" --data-file=-
  echo "  ✓ Generated & stored random 192-bit anf-explorer-origin-secret in Secret Manager (configure in Cloudflare Request Header Transform Rule)."
fi

echo ""
echo "=========================================================================="
echo " ✅ Foundation GCP Bootstrap Complete (${ENV_TARGET^^})!"
echo "=========================================================================="
(cd "${TF_DIR}" && terraform output)
echo ""
echo "Next steps:"
echo "  1. Create DNS A records pointing rpc & graphql domains to static_external_ip above."
echo "  2. Run: bash scripts/build-stack-images.sh ${ENV_TARGET} v1.0.0"
echo "  3. Run: bash scripts/deploy-stack.sh ${ENV_TARGET} v1.0.0 --ssl"
echo "  4. Add project_id & project_number to GitHub Actions Variables in aequitas-core."
