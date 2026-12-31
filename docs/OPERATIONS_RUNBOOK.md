# Aequitas Nexus Foundation — Platform Operations Runbook

> **Audience:** Foundation Engineering & Operations  
> **Scope:** `aequitas-core` (Substrate Solochain, Private Validator, Keyless RPC/Indexer Sentry, Subsquid GraphQL, Civic Explorer on Cloud Run, Cloudflare Option 3A, Terraform, and `@aequitas-nexus-foundation/sdk`)  
> **Last Updated:** 2026-12-31 (`spec_version: 105`, `transaction_version: 2`, SDK `v2.0.1`)

---

## 1. Architecture & Environment Quick Reference

### GCP Account & Projects
Always pass `--account=bgleadall@aequitasnexus.foundation --quiet` (or set `CLOUDSDK_CORE_ACCOUNT=bgleadall@aequitasnexus.foundation`) so Foundation operations never touch unrelated GCP projects.

| Attribute | Production (`prod`) | QA (`qa`) |
|---|---|---|
| **GCP Project ID** | `anf-ledger-prod` (`729636592136`) | `anf-ledger-qa` (`505761843226`) |
| **Region / Zone** | `us-east1` / `us-east1-b` | `us-east1` / `us-east1-b` |
| **Private Validator VM** | `anf-prod-validator` (`e2-small`, internal `10.142.0.3`, **no public IP**) | *(Combined into `anf-qa-node`)* |
| **Public RPC / Indexer VM** | `anf-prod-node` (`e2-medium`, static `34.139.37.91`, **0 signing keys**) | `anf-qa-node` (`e2-small`, static `34.138.19.6`, `--dev`) |
| **RPC Endpoint (WSS/HTTPS)** | `https://rpc.aequitasnexus.foundation` | `https://rpc-qa.aequitasnexus.foundation` |
| **GraphQL Endpoint** | `https://graphql.aequitasnexus.foundation/graphql` | `https://graphql-qa.aequitasnexus.foundation/graphql` |
| **Civic Explorer (Cloud Run)** | `https://explorer.aequitasnexus.foundation` | `https://explorer-qa.aequitasnexus.foundation` |
| **Git Branch** | `main` | `qa` |
| **Terraform State** | `gs://anf-ledger-prod-tfstate/aequitas-core/prod.tfstate` | `gs://anf-ledger-prod-tfstate/aequitas-core/qa.tfstate` |
| **Chain Mode** | Mainnet (`/chainspecs/anf-mainnet-raw.json`) | Dev (`--dev`, Sudo = `//Alice`) |
| **Prod Registrar SS58** | `5HQGTpX9REKQHsFLS9mqvF4AAWUrvVFCajnXCEWSi7uwkxbc` | `5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY` (`//Alice`) |
| **Validator Peer ID** | `12D3KooWGDTKCSLc8TojTE66x88ud2h8cSk8u89aCZtfzPe7ktsN` | N/A |

### Security Boundaries (Do Not Relax)
- **Private Validator (`anf-prod-validator`)**: No external IP, SSH strictly via IAP, VPC-only `TCP 30333` P2P with `anf-prod-node`, zero Secret Manager access, Private Google Access (`$0/mo`) for Artifact Registry pulls & Cloud Logging.
- **Public Sentry (`anf-prod-node`)**: Holds **zero** validator signing keys (`0` files in `keystore`), connects to `anf-prod-validator` over private VPC P2P (`--reserved-nodes /ip4/10.142.0.3/tcp/30333/p2p/... --reserved-only`), and shares its network namespace with `anf-indexer` so the indexer connects via `http://127.0.0.1:9944`.
- **Cloudflare Option 3A**:
  - GCE firewall allows `TCP 443` **strictly from Cloudflare's 15 published IPv4 CIDRs**; port `80` is closed.
  - Nginx enforces **TLS Full (Strict)** with wildcard Cloudflare Origin CA cert + **Authenticated Origin Pulls** (`ssl_verify_client on`).
  - `/graphql` enforces `POST`-only (`GET` returns `405`) + `X-Indexer-Secret` header (`403` if missing/wrong).
  - Cloud Run (`explorer*`) enforces fail-closed `X-Explorer-Origin-Secret` injected by Cloudflare Request Header Transform Rules (direct `*.run.app` returns `403`).
- **Offline Mainnet Sudo Key**: Never stored on any VM, container, GitHub secret, or Secret Manager.

---

## 2. Starting, Stopping & Checking System Health

### 2.1 QA Environment (`anf-qa-node`)
QA is configured with an automated GCP Instance Schedule (`anf-qa-node-business-hours`) that **starts Mon–Fri at 08:00** and **stops at 20:00 `America/New_York`**.

To start, stop, or inspect QA on demand outside scheduled hours:
```bash
bash scripts/qa-vm.sh status
bash scripts/qa-vm.sh start
bash scripts/qa-vm.sh stop
```

### 2.2 Production Environment (`anf-prod-validator` & `anf-prod-node`)
> **CRITICAL:** Never run two validator VMs with the same Aura/GRANDPA keystore simultaneously — doing so causes equivocation. Always stop the old validator before starting a replacement.

**Start Production (Validator first, then Sentry):**
```bash
gcloud compute instances start anf-prod-validator \
  --project=anf-ledger-prod --zone=us-east1-b \
  --account=bgleadall@aequitasnexus.foundation --quiet

gcloud compute instances start anf-prod-node \
  --project=anf-ledger-prod --zone=us-east1-b \
  --account=bgleadall@aequitasnexus.foundation --quiet
```

**Graceful Maintenance Stop (Sentry first, then Validator):**
```bash
gcloud compute instances stop anf-prod-node \
  --project=anf-ledger-prod --zone=us-east1-b \
  --account=bgleadall@aequitasnexus.foundation --quiet

gcloud compute instances stop anf-prod-validator \
  --project=anf-ledger-prod --zone=us-east1-b \
  --account=bgleadall@aequitasnexus.foundation --quiet
```

**Restart Docker Containers Only (Without Rebooting VMs):**
```bash
# Public RPC + Indexer Sentry
gcloud compute ssh anf-prod-node --project=anf-ledger-prod --zone=us-east1-b \
  --account=bgleadall@aequitasnexus.foundation --quiet --tunnel-through-iap \
  --command="cd /opt/anf-node && sudo docker compose --env-file .env.prod -f docker-compose.yml up -d --force-recreate"

# Private Validator
gcloud compute ssh anf-prod-validator --project=anf-ledger-prod --zone=us-east1-b \
  --account=bgleadall@aequitasnexus.foundation --quiet --tunnel-through-iap \
  --command="cd /opt/anf-validator && sudo docker compose --env-file .env.validator -f docker-compose.yml up -d --force-recreate"
```

### 2.3 5-Point Production Health Check
Run this after any deploy, reboot, or upgrade:
```bash
# 1. RPC peer health (expect peers: 1, isSyncing: false)
curl -sS -X POST https://rpc.aequitasnexus.foundation \
  -H "Content-Type: application/json" \
  -d '{"id":1,"jsonrpc":"2.0","method":"system_health","params":[]}' && echo ""

# 2. On-chain runtime version (expect specVersion: 105, transactionVersion: 2)
curl -sS -X POST https://rpc.aequitasnexus.foundation \
  -H "Content-Type: application/json" \
  -d '{"id":1,"jsonrpc":"2.0","method":"state_getRuntimeVersion","params":[]}' && echo ""

# 3. GraphQL lockdown (expect GET=405, POST without secret=403)
curl -s -o /dev/null -w "GET /graphql: %{http_code}\n" https://graphql.aequitasnexus.foundation/graphql
curl -s -o /dev/null -w "POST /graphql (no secret): %{http_code}\n" -X POST \
  https://graphql.aequitasnexus.foundation/graphql \
  -H "Content-Type: application/json" -d '{"query":"{ __typename }"}'

# 4. Civic Explorer end-to-end (expect 200)
curl -s -o /dev/null -w "Explorer stats: %{http_code}\n" https://explorer.aequitasnexus.foundation/api/explorer/stats

# 5. Direct GCE IP blocked (expect BLOCKED)
curl -sk --connect-timeout 3 https://34.139.37.91 >/dev/null 2>&1 && echo "OPEN (ALERT!)" || echo "BLOCKED (OK)"
```

**Check Container CPU & Indexer Sync on `anf-prod-node`:**
```bash
gcloud compute ssh anf-prod-node --project=anf-ledger-prod --zone=us-east1-b \
  --account=bgleadall@aequitasnexus.foundation --quiet --tunnel-through-iap \
  --command="sudo docker stats --no-stream && sudo docker logs --tail 10 anf-indexer"
```
Healthy baseline: `anf-indexer` < 2% CPU (`eta: 0s`), `anf-solochain` < 2% CPU, `anf-postgres` < 1% CPU.

---

## 3. Building & Deploying Updates

### 3.1 Solochain & Subsquid Indexer Containers
```bash
export CLOUDSDK_CORE_ACCOUNT=bgleadall@aequitasnexus.foundation

# Build & push images to GAR (replace v1.1.0 with target tag; add --indexer-only if only indexer changed)
bash scripts/build-stack-images.sh qa   v1.1.0
bash scripts/build-stack-images.sh prod v1.1.0

# Deploy Sentry + Indexer + Nginx Option 3A stack
bash scripts/deploy-stack.sh qa   v1.1.0
bash scripts/deploy-stack.sh prod v1.1.0

# Deploy Private Validator (Prod only, when solochain-node binary changes)
bash scripts/deploy-validator.sh prod v1.1.0
```

### 3.2 Civic Explorer (Cloud Run)
- **Automatic**: Pushing to `qa` triggers `.github/workflows/deploy-explorer-qa.yml`; merging `qa` → `main` triggers `.github/workflows/deploy-explorer.yml`.
- **Manual**: Trigger via GitHub Actions → **Workflow Dispatch**.
- Verify `https://explorer.aequitasnexus.foundation/api/explorer/runtime-manifest` returns `200` and matches the live runtime `wasmBlake2_256`.

### 3.3 Publishing `@aequitas-nexus-foundation/sdk` to npm
Publishing uses **npm OIDC Trusted Publishing** (no static npm tokens) locked to GitHub Environment `npm-publish`:
1. Bump `"version"` in `packages/sdk/package.json`.
2. Run `pnpm sdk:typecheck && pnpm sdk:build`.
3. Commit and push to `main` (and fast-forward `qa`).
4. Create and push an annotated tag matching `sdk-v*`:
   ```bash
   git tag -a sdk-v2.0.2 -m "Release @aequitas-nexus-foundation/sdk@2.0.2"
   git push origin sdk-v2.0.2
   ```
5. Watch **Publish `@aequitas-nexus-foundation/sdk` to npm** in GitHub Actions; verify on npmjs.com that provenance attestations show `True`.

---

## 4. Forkless On-Chain Runtime WASM Upgrades

Never replace `protocol/bin/solochain-node` with a different genesis chainspec on Mainnet — always upgrade via Substrate's forkless `system.setCode` extrinsic.

1. **Bump `spec_version`** in `protocol/runtime/src/lib.rs` (and `transaction_version` if any extrinsic signature changed).
2. **Re-run benchmarks** if any pallet extrinsic changed:
   ```bash
   CC=clang CXX=clang++ CXXFLAGS="-include cstdint" \
     cargo build --manifest-path protocol/Cargo.toml --release --features runtime-benchmarks -p solochain-template-node

   for P in pallet_hao_registry pallet_hao_credentials pallet_hao_referenda pallet_hao_audit_records; do
     ./protocol/target/release/solochain-template-node benchmark pallet \
       --chain dev --pallet "$P" --extrinsic "*" --steps 50 --repeat 20 \
       --wasm-execution=compiled --heap-pages=4096 \
       --output "protocol/runtime/src/weights/${P}.rs"
   done
   ```
3. **Compile release WASM** and record its Blake2-256 hash:
   ```bash
   cargo build --manifest-path protocol/Cargo.toml --release -p solochain-template-runtime
   b2sum -l 256 protocol/target/release/wbuild/solochain-template-runtime/solochain_template_runtime.compact.compressed.wasm
   ```
4. **Update `runtime-releases.json`** with the new `specVersion`, `transactionVersion`, `wasmBlake2_256`, and `wasmSizeBytes` so Explorer's `/code-trust` page verifies it automatically.
5. **Back up chain state** on `anf-prod-validator` (excluding `keystore`) before upgrading:
   ```bash
   gcloud compute ssh anf-prod-validator --project=anf-ledger-prod --zone=us-east1-b \
     --account=bgleadall@aequitasnexus.foundation --quiet --tunnel-through-iap \
     --command="sudo mkdir -p /var/backups/hao-chain && sudo chmod 700 /var/backups/hao-chain && \
       (sudo tar --warning=no-file-changed --exclude='*/keystore' --exclude='*/keystore/*' \
       -czf /var/backups/hao-chain/hao-chain-\$(date +%Y%m%d-%H%M%S).tar.gz -C /var/lib hao-chain || [ \$? -eq 1 ])"
   ```
6. **Submit the forkless upgrade** (test on QA first, then Mainnet). Use hidden `read -rsp` so the Sudo seed never enters shell history:
   ```bash
   read -rsp "Paste Sudo mnemonic/seed: " SUDO_URI && echo ""
   export SUDO_URI
   pnpm --filter @aequitas-nexus-foundation/sdk exec tsx ../../protocol/scripts/upgrade-runtime-wasm.ts \
     --release --rpc=wss://rpc.aequitasnexus.foundation
   unset SUDO_URI
   ```

---

## 5. Master Sudo & 3-of-5 `pallet-multisig` Guide

### 5.1 Bootstrapping or Removing an HOA Registrar (Current Single-Key Sudo)
```bash
read -rsp "Paste Mainnet Sudo mnemonic/seed: " SUDO_URI && echo ""
read -rp  "Target Registrar SS58 address:    " TARGET_SS58
export SUDO_URI TARGET_SS58

pnpm --filter @aequitas-nexus-foundation/sdk exec tsx -e '
import { Keyring, getPolkadotApi } from "./src";
(async () => {
  const api = await getPolkadotApi("wss://rpc.aequitasnexus.foundation");
  const sudo = new Keyring({ type: "sr25519" }).addFromUri(process.env.SUDO_URI!);
  const target = process.env.TARGET_SS58!.trim();
  const call = api.tx.haoRegistry.setRegistrar(target, true); // set false to revoke
  await new Promise<void>((resolve, reject) => {
    api.tx.sudo.sudo(call).signAndSend(sudo, ({ status, dispatchError }) => {
      if (dispatchError) return reject(new Error(dispatchError.toString()));
      if (status.isFinalized) { console.log("Finalized:", status.asFinalized.toHex()); resolve(); }
    }).catch(reject);
  });
  console.log("Registrar status:", (await api.query.haoRegistry.registrars(target)).toHuman());
  await api.disconnect();
})();
'
unset SUDO_URI TARGET_SS58
```

### 5.2 Transitioning Master Sudo to a 3-of-5 `pallet-multisig`
`pallet-multisig` (`index 12`) is already live on Mainnet (`MaxSignatories = 16`, refundable proposal deposit = `1 UNIT + 0.1 UNIT × threshold` = `1.3 UNIT` for 3-of-5).

> **Rule:** Never generate all 5 keys on a single laptop. Perform this ceremony only when all 5 separate devices / hardware wallets / Foundation custodians are ready.

1. **Generate 5 independent cold `sr25519` accounts** (on 5 separate devices / hardware wallets / custodians). Collect only their **5 public SS58 addresses** (`S1..S5`).
2. **Derive the deterministic 3-of-5 multisig SS58 address (`M`)**:
   ```bash
   pnpm --filter @aequitas-nexus-foundation/sdk exec tsx -e '
   import { createKeyMulti, encodeAddress, sortAddresses } from "@polkadot/util-crypto";
   const signers = ["<S1>", "<S2>", "<S3>", "<S4>", "<S5>"];
   const sorted = sortAddresses(signers, 42);
   const multisig = encodeAddress(createKeyMulti(sorted, 3), 42);
   console.log("Sorted signatories:", sorted);
   console.log("3-of-5 Multisig SS58 (M):", multisig);
   '
   ```
   *(Note for SubWallet: Do not attach an existing signatory address as "watch-only" — SubWallet rejects addresses it already manages. Only attach `M` itself as watch-only if you want to monitor `M`'s balance.)*
3. **Fund all 5 signatories + `M`** from the current Sudo account (`10 UNIT` each covers tx fees and the refundable `1.3 UNIT` proposal deposit).
4. **Mandatory Dry-Run BEFORE Touching Sudo**:
   - **Signer 1**: calls `multisig.approveAsMulti(3, other4Sorted, null, callHash, maxWeight)` for a harmless `system.remark("anf-3of5-dry-run")`.
   - **Signer 2**: calls `multisig.approveAsMulti(3, other4Sorted, timepoint, callHash, maxWeight)` using the `(height, index)` timepoint from Signer 1's event.
   - **Signer 3**: calls `multisig.asMulti(3, other4Sorted, timepoint, fullEncodedCall, maxWeight)` — executes `system.remark` as `M` and refunds Signer 1's deposit.
   - **Verify `MultisigExecuted (Ok)`** on-chain before proceeding!
5. **Transfer Sudo to `M`**:
   - Current single-key Sudo submits `sudo.setKey(M)`.
   - Verify `api.query.sudo.key()` equals `M`. The old single-key seed immediately loses Sudo authority.
6. **Future 3-of-5 Sudo Operations** (runtime upgrades, `setRegistrar`, or rotating signatories via `sudo.setKey(M_new)`):
   - Encode the inner `sudo.sudo(...)` or `sudo.sudoUncheckedWeight(system.setCode(wasm), ...)` call.
   - Signer 1 proposes (`approveAsMulti`), Signer 2 co-signs (`approveAsMulti`), Signer 3 executes (`asMulti`).

---

## 6. Infrastructure, Terraform & Secrets Maintenance

### 6.1 Applying Terraform Changes
State is stored in `gs://anf-ledger-prod-tfstate` with automatic locking and versioning. Always run `terraform plan` first and confirm **0 unintended destroys**:
```bash
cd infra/terraform
TOKEN="$(gcloud auth print-access-token --account=bgleadall@aequitasnexus.foundation --quiet)"

GOOGLE_OAUTH_ACCESS_TOKEN="$TOKEN" terraform workspace select prod   # or qa
GOOGLE_OAUTH_ACCESS_TOKEN="$TOKEN" terraform plan  -var-file=envs/prod.tfvars
GOOGLE_OAUTH_ACCESS_TOKEN="$TOKEN" terraform apply -var-file=envs/prod.tfvars
```

### 6.2 Running OS / Docker Upgrades on Private Validator (`anf-prod-validator`)
Because `anf-prod-validator` uses **Private Google Access** (`$0/mo`, GAR & Logging only) with `enable_validator_nat = false` by default, temporarily enable Cloud NAT only when running `apt-get upgrade`:
```bash
cd infra/terraform
TOKEN="$(gcloud auth print-access-token --account=bgleadall@aequitasnexus.foundation --quiet)"
GOOGLE_OAUTH_ACCESS_TOKEN="$TOKEN" terraform workspace select prod

# 1. Enable temporary Cloud NAT
GOOGLE_OAUTH_ACCESS_TOKEN="$TOKEN" terraform apply -var-file=envs/prod.tfvars -var="enable_validator_nat=true"

# 2. Run OS security updates on anf-prod-validator via IAP SSH
gcloud compute ssh anf-prod-validator --project=anf-ledger-prod --zone=us-east1-b \
  --account=bgleadall@aequitasnexus.foundation --quiet --tunnel-through-iap \
  --command="sudo apt-get update && sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y"

# 3. Disable Cloud NAT immediately after
GOOGLE_OAUTH_ACCESS_TOKEN="$TOKEN" terraform apply -var-file=envs/prod.tfvars -var="enable_validator_nat=false"
```

### 6.3 Rotating Secrets
| Secret | GCP Secret Manager ID | Also Update |
|---|---|---|
| Indexer API Secret | `anf-indexer-secret` | Re-run `scripts/deploy-stack.sh` (updates Nginx map) + redeploy Explorer Cloud Run + update `dao4hoa` env |
| Explorer Origin Secret | `anf-explorer-origin-secret` | Cloudflare → Rules → Request Header Transform Rule (`X-Explorer-Origin-Secret`) + redeploy Explorer |
| Cloudflare Origin CA | `anf-cloudflare-origin-cert`, `anf-cloudflare-origin-key` | Valid until **2041-12-27**; re-run `scripts/deploy-stack.sh` after uploading new versions |

---

## 7. Troubleshooting Playbook

| Symptom | Root Cause | Fix |
|---|---|---|
| **`anf-indexer` burning >100% CPU & `403 Provided Host header is not whitelisted`** | Substrate's `HostFilterLayer` only permits `127.0.0.1` / `localhost` when `--rpc-cors` is restricted. | Ensure `docker-compose.yml` uses `network_mode: "service:solochain-node"` and `RPC_ENDPOINT=http://127.0.0.1:9944`, and Nginx RPC block sets `proxy_set_header Host 127.0.0.1:9944;`. |
| **`400 No required SSL certificate was sent` on RPC/GraphQL** | Cloudflare **Authenticated Origin Pulls (Global)** is toggled off. | Cloudflare Dashboard → SSL/TLS → Origin Server → Authenticated Origin Pulls → toggle **Global** ON. |
| **`anf-solochain` crash-looping with `Permission denied` on `/chainspecs` or `/data`** | Containers run as non-root UID `10001` (`anf`). | Ensure `Dockerfile.solochain` has `chmod -R a+rX /chainspecs` and VM host has `sudo chown -R 10001:10001 /var/lib/hao-chain/chain`. |
| **Nginx fails reload with `could not build map_hash` or `duplicate map_hash_bucket_size`** | `map_hash_bucket_size 128;` must appear **once** before the `map` directive in `/etc/nginx/conf.d/00-anf-indexer-secret.conf` (not duplicated in `01-anf-hardening.conf`). | Re-run `scripts/deploy-stack.sh` from latest `main`. |
| **Sentry node `peers: 0` after validator migration** | Sentry and Validator share the same `network/secret_ed25519` (self-dialing) or wrong `PEER_ID`. | Delete `secret_ed25519` on `anf-prod-node`, verify validator Peer ID via `sudo docker logs anf-validator \| grep "Local node identity"`, update `--reserved-nodes` in `/opt/anf-node/.env.prod`, and recreate `anf-solochain`. |
| **`gcloud` / Terraform hangs or fails with `invalid_rapt`** | Expired Google Workspace RAPT session or wrong active account. | Run `gcloud auth login bgleadall@aequitasnexus.foundation` and pass `GOOGLE_OAUTH_ACCESS_TOKEN="$(gcloud auth print-access-token --account=bgleadall@aequitasnexus.foundation --quiet)"` to Terraform. |
