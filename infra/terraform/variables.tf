variable "project_id" {
  description = "GCP Project ID (e.g., anf-ledger-qa or anf-ledger-prod)"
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
  description = "Baseline GCE machine type (keep cost minimal)"
  type        = string
  default     = "e2-medium"
}

variable "boot_disk_size_gb" {
  description = "OS boot disk size in GB"
  type        = number
  default     = 30
}

variable "chain_disk_size_gb" {
  description = "Dedicated persistent data disk size in GB for /var/lib/hao-chain"
  type        = number
  default     = 20
}

variable "chain_disk_type" {
  description = "Persistent disk type (pd-standard ~$0.04/GB/mo or pd-balanced ~$0.10/GB/mo)"
  type        = string
  default     = "pd-standard"
}

variable "snapshot_retention_days" {
  description = "Days to retain automated daily GCP snapshots of the chain data disk"
  type        = number
  default     = 30
}

variable "artifact_repo_id" {
  description = "Artifact Registry Docker repository ID"
  type        = string
  default     = "anf-registry"
}

variable "rpc_domain" {
  description = "Public HTTPS/WSS domain served by Nginx on this VM"
  type        = string
}
