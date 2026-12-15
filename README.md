# Aequitas Nexus Foundation — `aequitas-core`

Open-source (Apache-2.0) civic governance ledger infrastructure maintained by the **Aequitas Nexus Foundation** ([aequitasnexus.foundation](https://aequitasnexus.foundation)).

Provides immutable, zero-PII cryptographic proof anchoring, secret-ballot receipt verification, and statutory compliance auditing for community associations (Florida Chapter 720 / Chapter 718 and compatible jurisdictions).

## Public Endpoints

| Service | Production Endpoint |
| :--- | :--- |
| Foundation Website | `https://aequitasnexus.foundation` |
| Civic Blockchain Explorer | `https://explorer.aequitasnexus.foundation` |
| Public Substrate RPC (WSS) | `wss://rpc.aequitasnexus.foundation` |
| Subsquid GraphQL Indexer | `https://graphql.aequitasnexus.foundation/graphql` |
| Official TypeScript SDK | `@aequitas-nexus-foundation/sdk` |

## Repository Layout

```text
aequitas-core/
├── protocol/            # Self-contained Rust / Substrate Solochain workspace
│   ├── node/            # Solochain node CLI, Aura + GRANDPA consensus, RPC
│   ├── runtime/         # Substrate runtime (spec_version: 104)
│   ├── crates/          # Custom civic governance pallets
│   │   ├── hao-registry/       # Association registry & governing doc hashes
│   │   ├── hao-credentials/    # Parcel standing & soulbound role credentials
│   │   ├── hao-referenda/      # 7-track referenda, secret ballots & delegation
│   │   └── hao-audit-records/  # Document proof anchoring & superseding lineage
│   └── scripts/         # Node build/start and forkless WASM upgrade scripts
├── apps/
│   ├── indexer/         # Subsquid event processor & GraphQL API
│   └── explorer/        # Zero-wallet Civic Audit Explorer (Next.js)
├── packages/
│   └── sdk/             # Public `@aequitas-nexus-foundation/sdk` TypeScript client
├── docker/              # Decoupled Dockerfiles (solochain, indexer, explorer)
├── infra/terraform/     # Foundation GCP infrastructure templates
├── docs/                # Protocol & Explorer specifications
└── runtime-releases.json # Reproducible runtime manifest for /code-trust
```

## Quick Start (Local Development)

```bash
# Install TypeScript workspace dependencies
pnpm install

# Build and run local Substrate node (ws://127.0.0.1:9944)
pnpm node:build
pnpm node

# Build TypeScript SDK, Indexer, and Explorer
pnpm sdk:build
pnpm indexer:build
pnpm explorer:dev
```

## License

Licensed under the [Apache License, Version 2.0](./LICENSE).
