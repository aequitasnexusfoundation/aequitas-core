#!/usr/bin/env bash
# ==============================================================================
# Aequitas Nexus Foundation — Production Mainnet Genesis Generator
#
# Generates fresh cryptographic keys locally, saves PRIVATE mnemonics ONLY to
# ~/.anf-mainnet-keys.secret.txt (chmod 600, OUTSIDE git), and outputs the
# public raw chain spec to protocol/chainspecs/anf-mainnet-raw.json.
#
# Optional: Pass an existing Iris Prod Relayer SS58 address to fund at genesis:
#   EXISTING_RELAYER_SS58="5..." bash scripts/generate-prod-genesis.sh
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
NODE_BIN="${REPO_ROOT}/protocol/bin/solochain-node"
OUT_DIR="${REPO_ROOT}/protocol/chainspecs"
PLAIN_SPEC="/tmp/anf-mainnet-plain.json"
RAW_SPEC="${OUT_DIR}/anf-mainnet-raw.json"
SECRETS_FILE="${HOME}/.anf-mainnet-keys.secret.txt"

if [[ ! -x "${NODE_BIN}" ]]; then
  echo "ERROR: ${NODE_BIN} not found. Run: bash protocol/scripts/build-node.sh --release" >&2
  exit 1
fi

if [[ -f "${SECRETS_FILE}" ]]; then
  echo "ERROR: ${SECRETS_FILE} already exists. Back it up and move/delete it before regenerating." >&2
  exit 1
fi

mkdir -p "${OUT_DIR}"

echo "=========================================================================="
echo " Generating Fresh Production Keys for Aequitas Nexus Civic Mainnet"
echo "=========================================================================="

gen_key() {
  local scheme="$1"
  "${NODE_BIN}" key generate --scheme "${scheme}" --words 24 --output-type json
}

inspect_key() {
  local scheme="$1"
  local phrase="$2"
  "${NODE_BIN}" key inspect --scheme "${scheme}" --output-type json "${phrase}"
}

SUDO_JSON=$(gen_key sr25519)
SUDO_PHRASE=$(echo "${SUDO_JSON}" | python3 -c "import sys,json; print(json.load(sys.stdin)['secretPhrase'])")
SUDO_SS58=$(echo "${SUDO_JSON}" | python3 -c "import sys,json; print(json.load(sys.stdin)['ss58Address'])")

VAL_AURA_JSON=$(gen_key sr25519)
VAL_PHRASE=$(echo "${VAL_AURA_JSON}" | python3 -c "import sys,json; print(json.load(sys.stdin)['secretPhrase'])")
VAL_AURA_SS58=$(echo "${VAL_AURA_JSON}" | python3 -c "import sys,json; print(json.load(sys.stdin)['ss58Address'])")

VAL_GRAN_JSON=$(inspect_key ed25519 "${VAL_PHRASE}")
VAL_GRAN_SS58=$(echo "${VAL_GRAN_JSON}" | python3 -c "import sys,json; print(json.load(sys.stdin)['ss58Address'])")

if [[ -n "${EXISTING_RELAYER_SS58:-}" ]]; then
  RELAYER_PHRASE="(existing key provided via EXISTING_RELAYER_SS58)"
  RELAYER_SS58="${EXISTING_RELAYER_SS58}"
else
  RELAYER_JSON=$(gen_key sr25519)
  RELAYER_PHRASE=$(echo "${RELAYER_JSON}" | python3 -c "import sys,json; print(json.load(sys.stdin)['secretPhrase'])")
  RELAYER_SS58=$(echo "${RELAYER_JSON}" | python3 -c "import sys,json; print(json.load(sys.stdin)['ss58Address'])")
fi

umask 077
cat << SECRETS > "${SECRETS_FILE}"
================================================================================
AEQUITAS NEXUS FOUNDATION — MAINNET GENESIS SECRETS (STORE OFFLINE & SHRED FILE)
Generated: $(date -u +"%Y-%m-%dT%H:%M:%SZ")
================================================================================

1. FOUNDATION SUDO / GOVERNANCE KEY (KEEP STRICTLY OFFLINE — NEVER PUT ON VM)
   SS58 Address : ${SUDO_SS58}
   24-Word Seed : ${SUDO_PHRASE}

2. VALIDATOR 01 SESSION KEYS (INJECT ONLY INTO anf-prod-node KEYSTORE)
   Aura (sr25519)    : ${VAL_AURA_SS58}
   GRANDPA (ed25519) : ${VAL_GRAN_SS58}
   24-Word Seed      : ${VAL_PHRASE}

3. PRODUCTION RELAYER KEY (STORE IN IRIS GCP SECRET: hao-relayer-signer-uri)
   SS58 Address : ${RELAYER_SS58}
   24-Word Seed : ${RELAYER_PHRASE}
================================================================================
SECRETS
chmod 600 "${SECRETS_FILE}"

echo "[1/3] Exporting base chain spec..."
"${NODE_BIN}" build-spec --disable-default-bootnode --chain dev > "${PLAIN_SPEC}"

echo "[2/3] Patching genesis with Foundation Mainnet keys (zero //Alice or //Bob)..."
python3 - "${PLAIN_SPEC}" "${SUDO_SS58}" "${VAL_AURA_SS58}" "${VAL_GRAN_SS58}" "${RELAYER_SS58}" << 'PYEOF'
import json, sys

spec_path, sudo_ss58, aura_ss58, gran_ss58, relayer_ss58 = sys.argv[1:6]
with open(spec_path, "r", encoding="utf-8") as f:
    spec = json.load(f)

spec["name"] = "Aequitas Nexus Civic Mainnet"
spec["id"] = "anf_mainnet"
spec["chainType"] = "Live"
spec["protocolId"] = "anf"
spec["bootNodes"] = []
spec["properties"] = {
    "tokenSymbol": "ANF",
    "tokenDecimals": 12,
    "ss58Format": 42,
}

rt = spec["genesis"]["runtimeGenesis"]
rt.pop("preset", None)

endowment = 1 << 60
balances = [
    [sudo_ss58, endowment],
    [aura_ss58, endowment],
]
if relayer_ss58 not in {sudo_ss58, aura_ss58}:
    balances.append([relayer_ss58, endowment])

rt["patch"] = {
    "balances": {
        "balances": balances,
    },
    "aura": {
        "authorities": [aura_ss58],
    },
    "grandpa": {
        "authorities": [[gran_ss58, 1]],
    },
    "sudo": {
        "key": sudo_ss58,
    },
}

with open(spec_path, "w", encoding="utf-8") as f:
    json.dump(spec, f, indent=2)
PYEOF

echo "[3/3] Compiling canonical raw mainnet chain spec..."
"${NODE_BIN}" build-spec --chain "${PLAIN_SPEC}" --raw --disable-default-bootnode > "${RAW_SPEC}"
rm -f "${PLAIN_SPEC}"

echo "=========================================================================="
echo " ✅ Mainnet Genesis Generated Successfully!"
echo " • Public Chain Spec (commit to git): ${RAW_SPEC}"
echo " • Private Seeds (chmod 600, OFFLINE): ${SECRETS_FILE}"
echo " • Foundation Sudo SS58   : ${SUDO_SS58}"
echo " • Validator Aura SS58    : ${VAL_AURA_SS58}"
echo " • Validator GRANDPA SS58 : ${VAL_GRAN_SS58}"
echo " • Prod Relayer SS58      : ${RELAYER_SS58}"
echo "=========================================================================="
