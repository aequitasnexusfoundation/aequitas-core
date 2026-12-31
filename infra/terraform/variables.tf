variable "project_id" {
  description = "Foundation GCP Project ID (e.g., anf-ledger-qa or anf-ledger-prod)"
  type        = string
}

variable "environment" {
  description = "Environment identifier (qa or prod)"
  type        = string
  validation {
    condition     = contains(["qa", "prod"], var.environment)
    error_message = "environment must be either 'qa' or 'prod'."
  }
}

variable "github_repository" {
  description = "GitHub repository allowed to exchange OIDC tokens via Workload Identity Federation"
  type        = string
  default     = "aequitasnexusfoundation/aequitas-core"
}

variable "region" {
  description = "GCP region"
  type        = string
  default     = "us-east1"
}

variable "zone" {
  description = "GCP compute zone"
  type        = string
  default     = "us-east1-b"
}

variable "vm_name" {
  description = "Compute Engine VM name"
  type        = string
}

variable "machine_type" {
  description = "Baseline GCE machine type (runs solochain-node + Postgres 16 + Subsquid indexer)"
  type        = string
  default     = "e2-medium"
}

variable "boot_disk_size_gb" {
  description = "OS boot disk size in GB"
  type        = number
  default     = 30
}

variable "chain_disk_size_gb" {
  description = "Dedicated persistent data disk size in GB for /var/lib/hao-chain (chain state + Postgres 16)"
  type        = number
  default     = 50
}

variable "chain_disk_type" {
  description = "Persistent disk type (pd-standard or pd-balanced)"
  type        = string
  default     = "pd-balanced"
}

variable "snapshot_retention_days" {
  description = "Days to retain automated daily GCP snapshots of the chain/Postgres data disk"
  type        = number
  default     = 30
}

variable "artifact_repo_id" {
  description = "Artifact Registry Docker repository ID"
  type        = string
  default     = "anf-registry"
}

variable "rpc_domain" {
  description = "Public WSS/HTTPS domain for Substrate RPC (e.g., rpc.aequitasnexus.foundation)"
  type        = string
}

variable "graphql_domain" {
  description = "Public HTTPS domain for Subsquid GraphQL (e.g., graphql.aequitasnexus.foundation)"
  type        = string
}

variable "enable_dedicated_validator" {
  description = "When true, provisions a private-only validator VM (no public IP, VPC P2P only) separated from the public RPC/Indexer sentry VM."
  type        = bool
  default     = false
}

variable "validator_machine_type" {
  description = "GCE machine type for the dedicated private validator VM"
  type        = string
  default     = "e2-small"
}

variable "validator_chain_disk_size_gb" {
  description = "Dedicated persistent data disk size in GB for the private validator's chain state and keystore"
  type        = number
  default     = 50
}

variable "enable_validator_nat" {
  description = "When true, provisions Cloud Router + Cloud NAT for the private validator VM. Keep false by default (Private Google Access handles GAR/Logging at $0/mo) and toggle on temporarily only for rare OS/Docker apt upgrades."
  type        = bool
  default     = false
}

variable "enable_qa_schedule" {
  description = "When true, attaches a Compute Engine Instance Schedule to start the VM Mon-Fri 08:00 and stop at 20:00 America/New_York."
  type        = bool
  default     = false
}
