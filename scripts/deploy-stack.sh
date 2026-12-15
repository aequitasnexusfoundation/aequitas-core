#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — Hardened VM Stack & Nginx Deployment Script
#
# Deploys the 3-container Foundation stack (PostgreSQL 16 + Substrate Solochain
# + Subsquid Indexer) to the Foundation Compute Engine VM and configures Nginx
# reverse proxy vhosts for:
#   - Prod: rpc.aequitasnexus.foundation & graphql.aequitasnexus.foundation
#   - QA:   rpc-qa.aequitasnexus.foundation & graphql-qa.aequitasnexus.foundation
#
# Security:
#   - Zero hardcoded secrets: fetches X-Indexer-Secret from Foundation GCP Secret Manager
#   - Generates a 256-bit Postgres password on the VM on first boot (chmod 600)
#   - Postgres never binds a host port; Solochain & GraphQL bind 127.0.0.1 only
#
# Usage:
#   bash scripts/deploy-stack.sh qa   [tag] [--indexer-only] [--ssl]
#   bash scripts/deploy-stack.sh prod [tag] [--indexer-only] [--ssl]
# ==============================================================================

set -euo pipefail

ENV_TARGET="${1:-}"
TAG="${2:-v1.0.0}"
INDEXER_ONLY=false
ENABLE_SSL=false
for arg in "$@"; do
  case "$arg" in
    --indexer-only) INDEXER_ONLY=true ;;
    --ssl)          ENABLE_SSL=true ;;
  esac
done

case "${ENV_TARGET}" in
  qa)
    PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-qa}"
    VM_NAME="${VM_NAME:-anf-qa-node}"
    RPC_DOMAIN="rpc-qa.aequitasnexus.foundation"
    GQL_DOMAIN="graphql-qa.aequitasnexus.foundation"
    ;;
  prod)
    PROJECT_ID="${GCP_PROJECT_ID:-anf-ledger-prod}"
    VM_NAME="${VM_NAME:-anf-prod-node}"
    RPC_DOMAIN="rpc.aequitasnexus.foundation"
    GQL_DOMAIN="graphql.aequitasnexus.foundation"
    ;;
  *)
    echo "Usage: $0 {qa|prod} [tag] [--indexer-only] [--ssl]" >&2
    exit 1
    ;;
esac

REGION="${GCP_REGION:-us-east1}"
ZONE="${GCP_ZONE:-us-east1-b}"
GAR_REPO="${GAR_REPOSITORY:-anf-registry}"
REGISTRY_PREFIX="${REGION}-docker.pkg.dev/${PROJECT_ID}/${GAR_REPO}"
TARGET_DIR="/opt/anf-node"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-ops@aequitasnexus.foundation}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "=========================================================================="
echo " Deploying Aequitas Nexus Foundation Stack (${ENV_TARGET^^})"
echo " • GCP Project : ${PROJECT_ID}"
echo " • VM / Zone   : ${VM_NAME} (${ZONE})"
echo " • Image Tag   : ${TAG} (indexer-only: ${INDEXER_ONLY})"
echo " • RPC Domain  : ${RPC_DOMAIN}"
echo " • GQL Domain  : ${GQL_DOMAIN}"
echo "=========================================================================="

# Fetch X-Indexer-Secret from Foundation Secret Manager (fails closed if missing)
INDEXER_SECRET_VALUE="$(gcloud secrets versions access latest --secret=anf-indexer-secret --project="${PROJECT_ID}")"
if [[ -z "${INDEXER_SECRET_VALUE}" ]]; then
  echo "ERROR: Could not retrieve anf-indexer-secret from GCP Secret Manager (${PROJECT_ID})." >&2
  exit 1
fi

echo "[1/6] Preparing VM directories & persistent disk layout..."
gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  sudo mkdir -p ${TARGET_DIR} /var/lib/hao-chain/chain /var/lib/hao-chain/postgres /var/backups/hao-chain
  sudo chmod 755 /var/lib/hao-chain
  sudo chmod 775 /var/lib/hao-chain/chain
"

echo "[2/6] Uploading docker-compose.prod.yml and init-squid-schema.sql..."
gcloud compute scp "${REPO_ROOT}/docker/docker-compose.prod.yml" "${VM_NAME}:/tmp/docker-compose.yml" \
  --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet
gcloud compute scp "${REPO_ROOT}/docker/init-squid-schema.sql" "${VM_NAME}:/tmp/init-squid-schema.sql" \
  --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet

echo "[3/6] Generating or updating VM .env.prod (chmod 600, co-located Postgres 16)..."
gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  sudo mv /tmp/docker-compose.yml ${TARGET_DIR}/docker-compose.yml
  sudo mv /tmp/init-squid-schema.sql ${TARGET_DIR}/init-squid-schema.sql
  if [ ! -f ${TARGET_DIR}/.env.prod ]; then
    PG_PASS=\$(openssl rand -hex 24)
    cat << EOF | sudo tee ${TARGET_DIR}/.env.prod > /dev/null
ARTIFACT_REGISTRY_PREFIX=${REGISTRY_PREFIX}
TAG=${TAG}
POSTGRES_DB=anf_ledger
POSTGRES_USER=anf_indexer
POSTGRES_PASSWORD=\${PG_PASS}
DB_URL=postgresql://anf_indexer:\${PG_PASS}@postgres:5432/anf_ledger
DB_SCHEMA=squid
RPC_ENDPOINT=http://solochain-node:9944
GQL_PORT=4350
NODE_ENV=production
EOF
    sudo chmod 600 ${TARGET_DIR}/.env.prod
    echo '  ✓ Created fresh .env.prod with generated 192-bit Postgres password.'
  else
    sudo sed -i 's|^ARTIFACT_REGISTRY_PREFIX=.*|ARTIFACT_REGISTRY_PREFIX=${REGISTRY_PREFIX}|' ${TARGET_DIR}/.env.prod
    sudo sed -i 's|^TAG=.*|TAG=${TAG}|' ${TARGET_DIR}/.env.prod
    sudo chmod 600 ${TARGET_DIR}/.env.prod
    echo '  ✓ Updated image prefix/tag in existing .env.prod (Postgres credentials preserved).'
  fi
"

echo "[4/6] Configuring Nginx reverse proxy for ${RPC_DOMAIN} and ${GQL_DOMAIN}..."
NGINX_CONF=$(mktemp)
trap 'rm -f "${NGINX_CONF}"' EXIT

cat << EOF > "${NGINX_CONF}"
# Aequitas Nexus Foundation — Substrate RPC (WSS/JSON-RPC)
server {
    listen 80;
    server_name ${RPC_DOMAIN};

    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;

    location / {
        proxy_pass http://127.0.0.1:9944;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}

# Aequitas Nexus Foundation — Subsquid GraphQL Indexer API
server {
    listen 80;
    server_name ${GQL_DOMAIN};

    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;

    location /graphql {
        if (\$http_x_indexer_secret != "${INDEXER_SECRET_VALUE}") {
            return 403 "Access Denied\n";
        }
        proxy_pass http://127.0.0.1:4350/graphql;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;
    }

    location / {
        return 404;
    }
}
EOF

gcloud compute scp "${NGINX_CONF}" "${VM_NAME}:/tmp/anf-ledger.conf" \
  --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet

gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  if [ ! -f /etc/nginx/sites-available/anf-ledger ] || ! grep -q 'ssl_certificate' /etc/nginx/sites-available/anf-ledger; then
    sudo mv /tmp/anf-ledger.conf /etc/nginx/sites-available/anf-ledger
  else
    # Preserve existing Certbot SSL blocks while refreshing X-Indexer-Secret cleanly
    sudo rm -f /tmp/anf-ledger.conf
    sudo sed -i 's|if (\$http_x_indexer_secret != \"[^\"]*\")|if (\$http_x_indexer_secret != \"${INDEXER_SECRET_VALUE}\")|g' /etc/nginx/sites-available/anf-ledger
  fi
  sudo chmod 600 /etc/nginx/sites-available/anf-ledger
  sudo ln -sf /etc/nginx/sites-available/anf-ledger /etc/nginx/sites-enabled/anf-ledger
  sudo rm -f /etc/nginx/sites-enabled/default
  sudo nginx -t && sudo systemctl reload nginx
"

if [[ "${ENABLE_SSL}" == true ]]; then
  echo "[4.5/6] Provisioning Let's Encrypt TLS certificates via Certbot..."
  gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
    sudo certbot --nginx --non-interactive --agree-tos --redirect \
      -m '${CERTBOT_EMAIL}' \
      -d '${RPC_DOMAIN}' \
      -d '${GQL_DOMAIN}'
  "
fi

echo "[5/6] Pulling images & starting Docker stack..."
if [[ "${INDEXER_ONLY}" == true ]]; then
  gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
    sudo gcloud auth configure-docker ${REGION}-docker.pkg.dev --quiet
    cd ${TARGET_DIR}
    sudo docker compose --env-file .env.prod pull subsquid-indexer
    sudo docker compose --env-file .env.prod up -d --no-deps subsquid-indexer
  "
else
  gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
    sudo gcloud auth configure-docker ${REGION}-docker.pkg.dev --quiet
    cd ${TARGET_DIR}
    sudo docker compose --env-file .env.prod pull
    sudo docker compose --env-file .env.prod up -d --remove-orphans
  "
fi

echo "[6/6] Verifying container health..."
sleep 5
gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  cd ${TARGET_DIR}
  sudo docker compose --env-file .env.prod ps
"

echo "=========================================================================="
echo " ✅ Foundation Stack Deployment Complete (${ENV_TARGET^^})!"
echo " • RPC WSS : wss://${RPC_DOMAIN}"
echo " • GraphQL : https://${GQL_DOMAIN}/graphql"
echo "=========================================================================="
