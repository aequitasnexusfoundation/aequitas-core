output "project_id" {
  description = "Foundation GCP Project ID (set as GitHub repo var GCP_PROJECT_ID / GCP_QA_PROJECT_ID)"
  value       = var.project_id
}

output "project_number" {
  description = "Foundation GCP Project Number (set as GitHub repo var GCP_PROJECT_NUMBER / GCP_QA_PROJECT_NUMBER)"
  value       = data.google_project.current.number
}

output "vm_name" {
  description = "Provisioned Compute Engine VM name"
  value       = google_compute_instance.hao_node.name
}

output "static_external_ip" {
  description = "Static external IPv4 address — point DNS A records for rpc_domain and graphql_domain here"
  value       = google_compute_address.node_ip.address
}

output "chain_data_disk_name" {
  description = "Protected persistent disk backing /var/lib/hao-chain (chain + co-located Postgres 16)"
  value       = google_compute_disk.chain_data.name
}

output "artifact_registry_url" {
  description = "Docker registry base URL for pushing Foundation images"
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.hao_registry.repository_id}"
}

output "wif_provider_name" {
  description = "Workload Identity Federation provider resource name for GitHub Actions"
  value       = google_iam_workload_identity_pool_provider.github_provider.name
}

output "github_deployer_sa" {
  description = "Least-privilege GitHub Actions deployer service account email"
  value       = google_service_account.github_deployer.email
}

output "explorer_runner_sa" {
  description = "Least-privilege Cloud Run Explorer runtime service account email"
  value       = google_service_account.explorer_runner.email
}

output "rpc_domain" {
  description = "Configured Substrate RPC domain"
  value       = var.rpc_domain
}

output "graphql_domain" {
  description = "Configured Subsquid GraphQL domain"
  value       = var.graphql_domain
}

output "validator_vm_name" {
  description = "Private validator Compute Engine VM name (when enable_dedicated_validator = true)"
  value       = var.enable_dedicated_validator ? google_compute_instance.hao_validator[0].name : null
}

output "validator_internal_ip" {
  description = "Private VPC IPv4 address of the dedicated validator VM (used for --reserved-nodes on the RPC/Sentry VM)"
  value       = var.enable_dedicated_validator ? google_compute_instance.hao_validator[0].network_interface[0].network_ip : null
}
