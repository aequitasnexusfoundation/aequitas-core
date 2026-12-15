# Aequitas Nexus Foundation — Terraform Infrastructure (GCP)

Provisions the dedicated Foundation Compute Engine VM, persistent RocksDB chain-state disk (protected by `prevent_destroy` + daily snapshots), Artifact Registry repository, firewall rules, and Secret Manager entry for the decoupled Substrate solochain + Subsquid indexer stack.

## Quick Start

1. Copy the appropriate example variables file and fill in your Foundation GCP project ID:
   ```bash
   cp envs/prod.tfvars.example envs/prod.tfvars
   # Edit envs/prod.tfvars (gitignored)
   ```
2. Initialize and plan:
   ```bash
   terraform init
   terraform workspace select prod || terraform workspace new prod
   terraform plan -var-file=envs/prod.tfvars
   terraform apply -var-file=envs/prod.tfvars
   ```
