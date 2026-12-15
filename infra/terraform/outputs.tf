output "vm_name" {
  description = "Provisioned Compute Engine VM name"
  value       = google_compute_instance.hao_node.name
}

output "static_external_ip" {
  description = "Static external IPv4 address for DNS A record"
  value       = google_compute_address.node_ip.address
}

output "chain_data_disk_name" {
  description = "Protected persistent disk backing /var/lib/hao-chain"
  value       = google_compute_disk.chain_data.name
}

output "artifact_registry_url" {
  description = "Docker registry base URL for pushing images"
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.hao_registry.repository_id}"
}

output "indexer_secret_id" {
  description = "GCP Secret Manager resource ID for X-Indexer-Secret"
  value       = google_secret_manager_secret.indexer_secret.id
}
