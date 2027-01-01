## Summary
<!-- Briefly describe what this PR changes and why. -->

## Related Issue
<!-- Closes #... -->

## Scope of Changes
- [ ] `protocol/` (Substrate pallets, runtime, benchmarks, weights)
- [ ] `packages/sdk/` (`@aequitas-nexus-foundation/sdk`)
- [ ] `apps/explorer/` (Civic Explorer)
- [ ] `apps/indexer/` (Subsquid Indexer)
- [ ] `infra/` / `docker/` / `scripts/` / `.github/`
- [ ] Documentation only

## Security & Quality Checklist
- [ ] Targets `qa` (or is an approved `qa -> main` promotion / hotfix)
- [ ] No secrets, mnemonics, private keys, or homeowner PII included
- [ ] Relevant local checks pass (`pnpm sdk:typecheck && pnpm sdk:build`, `pnpm indexer:build`, `pnpm explorer:build`, `cargo test`)
- [ ] **If `protocol/` changed:** Origin checks, checked arithmetic, and storage bounds reviewed; `benchmarking.rs` & calibrated weights updated if extrinsics changed; `runtime-releases.json` updated if releasing a new `spec_version`
- [ ] **If `packages/sdk/` changed:** Breaking changes documented and version bump noted
- [ ] **If `infra/` changed:** `terraform plan` reviewed with zero unintended destroys
