#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — Hardened VM Stack & Nginx Deployment Script
#
# Deploys the 3-container Foundation stack (PostgreSQL 16 + Substrate Solochain
# + Subsquid Indexer) to the Foundation Compute Engine VM and configures Nginx
# reverse proxy vhosts (HTTPS :443 ONLY behind Cloudflare Option 3A):
#   - Prod: rpc.aequitasnexus.foundation & graphql.aequitasnexus.foundation
#   - QA:   rpc-qa.aequitasnexus.foundation & graphql-qa.aequitasnexus.foundation
#
# Security (Option 3A — Cloudflare Full Strict + Authenticated Origin Pulls):
#   - Zero hardcoded secrets: fetches X-Indexer-Secret and Cloudflare Origin CA
#     cert/key from Foundation GCP Secret Manager (streamed via stdin, never CLI args)
#   - Port 80 is closed; Nginx listens strictly on HTTPS :443 with mTLS
#     (ssl_verify_client on against Cloudflare Authenticated Origin Pulls CA)
#   - Real client IP restored via CF-Connecting-IP; per-IP limit_conn & limit_req
#   - Postgres never binds a host port; Solochain & GraphQL bind 127.0.0.1 only
#   - Solochain & Indexer run as non-root UID 10001
#
# Usage:
#   bash scripts/deploy-stack.sh qa   [tag] [--indexer-only]
#   bash scripts/deploy-stack.sh prod [tag] [--indexer-only]
# ==============================================================================

set -euo pipefail

ENV_TARGET="${1:-}"
TAG="${2:-v1.0.0}"
INDEXER_ONLY=false
for arg in "$@"; do
  case "$arg" in
    --indexer-only) INDEXER_ONLY=true ;;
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
    echo "Usage: $0 {qa|prod} [tag] [--indexer-only]" >&2
    exit 1
    ;;
esac

REGION="${GCP_REGION:-us-east1}"
ZONE="${GCP_ZONE:-us-east1-b}"
GAR_REPO="${GAR_REPOSITORY:-anf-registry}"
REGISTRY_PREFIX="${REGION}-docker.pkg.dev/${PROJECT_ID}/${GAR_REPO}"
TARGET_DIR="/opt/anf-node"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "=========================================================================="
echo " Deploying Aequitas Nexus Foundation Stack (${ENV_TARGET^^})"
echo " • GCP Project : ${PROJECT_ID}"
echo " • VM / Zone   : ${VM_NAME} (${ZONE})"
echo " • Image Tag   : ${TAG} (indexer-only: ${INDEXER_ONLY})"
echo " • RPC Domain  : https://${RPC_DOMAIN} (WSS, Cloudflare Option 3A)"
echo " • GQL Domain  : https://${GQL_DOMAIN}/graphql (mTLS + X-Indexer-Secret)"
echo "=========================================================================="

# Fetch X-Indexer-Secret from Foundation Secret Manager (fails closed if missing or malformed)
INDEXER_SECRET_VALUE="$(gcloud secrets versions access latest --secret=anf-indexer-secret --project="${PROJECT_ID}")"
if [[ -z "${INDEXER_SECRET_VALUE}" || ! "${INDEXER_SECRET_VALUE}" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "ERROR: anf-indexer-secret is missing or contains disallowed characters in GCP Secret Manager (${PROJECT_ID})." >&2
  exit 1
fi

# Fetch Cloudflare Origin CA cert & private key from GCP Secret Manager (fails closed if missing)
CF_ORIGIN_CERT="$(gcloud secrets versions access latest --secret=anf-cloudflare-origin-cert --project="${PROJECT_ID}")"
CF_ORIGIN_KEY="$(gcloud secrets versions access latest --secret=anf-cloudflare-origin-key --project="${PROJECT_ID}")"
if [[ -z "${CF_ORIGIN_CERT}" || -z "${CF_ORIGIN_KEY}" ]]; then
  echo "ERROR: Upload Cloudflare Origin CA cert & key to Secret Manager first:" >&2
  echo "  gcloud secrets versions add anf-cloudflare-origin-cert --project=${PROJECT_ID} --data-file=/path/to/origin.pem" >&2
  echo "  gcloud secrets versions add anf-cloudflare-origin-key  --project=${PROJECT_ID} --data-file=/path/to/origin.key" >&2
  exit 1
fi

echo "[1/6] Preparing VM directories, non-root chain ownership & TLS keystore..."
gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  sudo mkdir -p ${TARGET_DIR} /var/lib/hao-chain/chain /var/lib/hao-chain/postgres /var/backups/hao-chain /etc/ssl/cloudflare
  sudo chmod 755 /var/lib/hao-chain
  sudo chmod 700 /var/backups/hao-chain /etc/ssl/cloudflare
  sudo chown -R 10001:10001 /var/lib/hao-chain/chain
  sudo chmod 750 /var/lib/hao-chain/chain
  if [ ! -s /etc/ssl/cloudflare/origin-pull-ca.pem ]; then
    sudo curl -fsSL https://developers.cloudflare.com/ssl/static/authenticated_origin_pull_ca.pem -o /etc/ssl/cloudflare/origin-pull-ca.pem
    sudo grep -q 'BEGIN CERTIFICATE' /etc/ssl/cloudflare/origin-pull-ca.pem
    sudo chmod 644 /etc/ssl/cloudflare/origin-pull-ca.pem
  fi
"

# Stream Cloudflare Origin CA cert & key via stdin (never passed in CLI arguments)
printf '%s\n' "${CF_ORIGIN_CERT}" | gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  sudo install -m 644 -o root -g root /dev/stdin /etc/ssl/cloudflare/origin.crt
"
printf '%s\n' "${CF_ORIGIN_KEY}" | gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  sudo install -m 600 -o root -g root /dev/stdin /etc/ssl/cloudflare/origin.key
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

echo "[4/6] Configuring hardened HTTPS-only Nginx reverse proxy (Cloudflare Option 3A)..."

# Stream X-Indexer-Secret Nginx map via stdin (never exposed in CLI args or sites-available)
printf 'map_hash_bucket_size 128;\nmap $http_x_indexer_secret $anf_indexer_auth {\n    default 0;\n    "%s" 1;\n}\n' "${INDEXER_SECRET_VALUE}" | \
  gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
    sudo install -m 600 -o root -g root /dev/stdin /etc/nginx/conf.d/00-anf-indexer-secret.conf
  "

NGINX_GLOBAL_CONF=$(mktemp)
NGINX_SITE_CONF=$(mktemp)
trap 'rm -f "${NGINX_GLOBAL_CONF}" "${NGINX_SITE_CONF}"' EXIT

cat << 'EOF' > "${NGINX_GLOBAL_CONF}"
# Aequitas Nexus Foundation — Hardened Global HTTP Directives (Cloudflare Option 3A)
server_tokens off;
map_hash_bucket_size 128;

# Restore real client IP strictly from Cloudflare proxy CIDRs
set_real_ip_from 173.245.48.0/20;
set_real_ip_from 103.21.244.0/22;
set_real_ip_from 103.22.200.0/22;
set_real_ip_from 103.31.4.0/22;
set_real_ip_from 141.101.64.0/18;
set_real_ip_from 108.162.192.0/18;
set_real_ip_from 190.93.240.0/20;
set_real_ip_from 188.114.96.0/20;
set_real_ip_from 197.234.240.0/22;
set_real_ip_from 198.41.128.0/17;
set_real_ip_from 162.158.0.0/15;
set_real_ip_from 104.16.0.0/13;
set_real_ip_from 104.24.0.0/14;
set_real_ip_from 172.64.0.0/13;
set_real_ip_from 131.0.72.0/22;
real_ip_header CF-Connecting-IP;
real_ip_recursive on;

# Per-IP WebSocket connection & request rate limits (mitigates RPC/GraphQL DoS)
limit_conn_zone $binary_remote_addr zone=anf_ws_conn:10m;
limit_req_zone  $binary_remote_addr zone=anf_rpc_req:10m rate=30r/s;
limit_req_zone  $binary_remote_addr zone=anf_gql_req:10m rate=20r/s;
limit_conn_status 429;
limit_req_status 429;
EOF

cat << EOF > "${NGINX_SITE_CONF}"
# Reject unknown Host headers on :443
server {
    listen 443 ssl http2 default_server;
    server_name _;

    ssl_certificate        /etc/ssl/cloudflare/origin.crt;
    ssl_certificate_key    /etc/ssl/cloudflare/origin.key;
    ssl_client_certificate /etc/ssl/cloudflare/origin-pull-ca.pem;
    ssl_verify_client      on;
    ssl_protocols          TLSv1.2 TLSv1.3;

    return 444;
}

# Aequitas Nexus Foundation — Substrate RPC (WSS/JSON-RPC, HTTPS :443 only)
server {
    listen 443 ssl http2;
    server_name ${RPC_DOMAIN};

    ssl_certificate        /etc/ssl/cloudflare/origin.crt;
    ssl_certificate_key    /etc/ssl/cloudflare/origin.key;
    ssl_client_certificate /etc/ssl/cloudflare/origin-pull-ca.pem;
    ssl_verify_client      on;
    ssl_protocols          TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;

    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;

    client_max_body_size 256k;

    location / {
        limit_conn anf_ws_conn 25;
        limit_req  zone=anf_rpc_req burst=60 nodelay;

        proxy_pass http://127.0.0.1:9944;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host 127.0.0.1:9944;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }
}

# Aequitas Nexus Foundation — Subsquid GraphQL Indexer API (HTTPS :443 + mTLS + X-Indexer-Secret)
server {
    listen 443 ssl http2;
    server_name ${GQL_DOMAIN};

    ssl_certificate        /etc/ssl/cloudflare/origin.crt;
    ssl_certificate_key    /etc/ssl/cloudflare/origin.key;
    ssl_client_certificate /etc/ssl/cloudflare/origin-pull-ca.pem;
    ssl_verify_client      on;
    ssl_protocols          TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;

    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "DENY" always;

    client_max_body_size 64k;

    location = /graphql {
        if (\$request_method != POST) {
            return 405;
        }
        if (\$anf_indexer_auth = 0) {
            return 403 "Access Denied\n";
        }

        limit_req zone=anf_gql_req burst=40 nodelay;

        proxy_pass http://127.0.0.1:4350/graphql;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_read_timeout 30s;
        proxy_send_timeout 30s;
    }

    location / {
        return 404;
    }
}
EOF

gcloud compute scp "${NGINX_GLOBAL_CONF}" "${VM_NAME}:/tmp/01-anf-hardening.conf" \
  --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet
gcloud compute scp "${NGINX_SITE_CONF}" "${VM_NAME}:/tmp/anf-ledger.conf" \
  --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet

gcloud compute ssh "${VM_NAME}" --zone="${ZONE}" --project="${PROJECT_ID}" --tunnel-through-iap --quiet --command="
  sudo mv /tmp/01-anf-hardening.conf /etc/nginx/conf.d/01-anf-hardening.conf
  sudo chmod 644 /etc/nginx/conf.d/01-anf-hardening.conf
  sudo mv /tmp/anf-ledger.conf /etc/nginx/sites-available/anf-ledger
  sudo chmod 644 /etc/nginx/sites-available/anf-ledger
  sudo ln -sf /etc/nginx/sites-available/anf-ledger /etc/nginx/sites-enabled/anf-ledger
  sudo rm -f /etc/nginx/sites-enabled/default
  sudo nginx -t && sudo systemctl reload nginx
"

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
echo " • RPC WSS : wss://${RPC_DOMAIN} (Cloudflare Full Strict + mTLS)"
echo " • GraphQL : https://${GQL_DOMAIN}/graphql (POST-only + mTLS + X-Indexer-Secret)"
echo "=========================================================================="
