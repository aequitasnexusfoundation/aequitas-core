# `@aequitas-nexus-foundation/sdk`

Official open-source TypeScript SDK for the **Aequitas Nexus Foundation** Civic Governance Solochain (`aequitas-core`).

## Capabilities

* **Substrate Pallet Clients:** Typed extrinsics and storage queries for `haoRegistry`, `haoCredentials`, `haoReferenda`, and `haoAuditRecords`.
* **Gas Relayer Primitives:** Sponsored and external-signer extrinsic submission helpers (`executeSponsoredExtrinsic`, `executeCustodialExtrinsic`, `sponsorExistentialDeposit`).
* **Zero-Trust Verification:** Dependency-free WebCrypto SHA-256 document hashing and anonymous ballot receipt hashing (`computeSha256Hex`, `computeVoteReceiptHash`).
* **Substrate Signatures (SIWS):** Stateless sr25519/ed25519/ecdsa keypair generation and signature verification (`generateSubstrateKeypair`, `verifySubstrateWalletSignature`).
* **ANF Statutory Registry Standards:** Canonical metadata for Foundation Statutory Tracks #1–#7 (`ANF_REGISTRY_TRACK_META`, `getAnfRegistryTrackMeta`).

## Installation

```bash
pnpm add @aequitas-nexus-foundation/sdk
# or
npm install @aequitas-nexus-foundation/sdk
```

## License

Apache License 2.0 — Copyright Aequitas Nexus Foundation ([aequitasnexus.foundation](https://aequitasnexus.foundation)).
