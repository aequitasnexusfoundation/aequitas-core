# Contributing to `aequitas-core`

Thank you for contributing to the Aequitas Nexus Foundation's open-source civic governance protocol!

## Contribution Model (Fork & Pull Request Only)

Direct pushes to `main` and `qa` are restricted. All changes — from external contributors and maintainers alike — follow a **Fork → Pull Request → Review → Merge** workflow:

1. **Fork** [aequitasnexusfoundation/aequitas-core](https://github.com/aequitasnexusfoundation/aequitas-core) to your personal GitHub account.
2. **Create a feature branch** from `qa` (for new features and fixes) or `main` (for urgent hotfixes):
   ```bash
   git checkout -b feat/short-description
   ```
3. **Commit with signed commits** (SSH or GPG signing is strongly recommended and required on protected branches) and [Conventional Commits](https://www.conventionalcommits.org/) prefixes (`feat:`, `fix:`, `security:`, `chore:`, `docs:`).
4. **Open a Pull Request** targeting `qa` first (changes are validated on QA before fast-forward promotion to `main`).
5. **Pass all required CI checks** and receive **Code Owner approval** before merging.

## Local Development & Verification

### TypeScript Packages (`sdk`, `indexer`, `explorer`)
```bash
pnpm install --frozen-lockfile
pnpm sdk:typecheck && pnpm sdk:build
pnpm indexer:build
pnpm explorer:typecheck && pnpm explorer:build
```

### Substrate Protocol (`protocol/`)
```bash
# Check workspace & run runtime security integration tests
SKIP_WASM_BUILD=1 cargo check --manifest-path protocol/Cargo.toml
SKIP_WASM_BUILD=1 cargo test --manifest-path protocol/Cargo.toml \
  -p solochain-template-runtime -p hao-registry -p hao-credentials -p hao-referenda -p hao-audit-records

# Verify runtime-benchmarks feature compiles cleanly
SKIP_WASM_BUILD=1 cargo check --manifest-path protocol/Cargo.toml \
  --features runtime-benchmarks -p solochain-template-runtime
```

### Pallet Changes Checklist
If your PR adds or modifies extrinsics or storage in `protocol/crates/hao-*`:
- Update the corresponding `benchmarking.rs` suite and regenerate calibrated weights in `protocol/runtime/src/weights/` using `solochain-template-node benchmark pallet`.
- Add or update unit/security tests in `protocol/runtime/src/lib.rs` (`mod security_tests`).
- Never relax origin checks (`ensure_hao_admin_or_root`, `Registrars`, or `ProxyType::HaoRelayer`) without explicit security review.
- If proposing a runtime release, bump `spec_version` (and `transaction_version` for extrinsic signature changes) and update `runtime-releases.json`.

## Security & Secrets
- **Never commit** private keys, mnemonics, `.env` files, GCP credentials, or real homeowner PII.
- Report security vulnerabilities privately per [SECURITY.md](./SECURITY.md) — never open a public issue or PR for an unpatched vulnerability.

## Licensing (Apache-2.0)
By submitting a Pull Request, you certify that you have the right to submit the work and agree that your contributions will be licensed under the [Apache License 2.0](./LICENSE).
