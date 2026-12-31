locals {
  network_tag           = "anf-node-${var.environment}"
  validator_network_tag = "anf-validator-${var.environment}"
  validator_vm_name     = "${replace(var.vm_name, "-node", "")}-validator"
  # Cloudflare published IPv4 ranges (https://www.cloudflare.com/ips-v4)
  cloudflare_ipv4_cidrs = [
    "173.245.48.0/20",
    "103.21.244.0/22",
    "103.22.200.0/22",
    "103.31.4.0/22",
    "141.101.64.0/18",
    "108.162.192.0/18",
    "190.93.240.0/20",
    "188.114.96.0/20",
    "197.234.240.0/22",
    "198.41.128.0/17",
    "162.158.0.0/15",
    "104.16.0.0/13",
    "104.24.0.0/14",
    "172.64.0.0/13",
    "131.0.72.0/22",
  ]
  github_allowed_ref = var.environment == "prod" ? "refs/heads/main" : "refs/heads/qa"
  github_allowed_env = var.environment == "prod" ? "production" : "qa"
  common_labels = {
    app         = "aequitas-nexus-foundation"
    environment = var.environment
    managed_by  = "terraform"
  }
  required_apis = toset([
    "compute.googleapis.com",
    "run.googleapis.com",
    "artifactregistry.googleapis.com",
    "secretmanager.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
  ])
}

data "google_project" "current" {
  project_id = var.project_id
}

# 0. Enable Required Foundation GCP APIs
resource "google_project_service" "apis" {
  for_each           = local.required_apis
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

# ==============================================================================
# 1. LEAST-PRIVILEGE SERVICE ACCOUNTS
# ==============================================================================

# Compute Engine VM SA (Artifact Registry reader + Secret Manager reader + logs)
resource "google_service_account" "node_vm" {
  account_id   = "anf-node-vm"
  display_name = "ANF Solochain & Indexer VM (${var.environment})"
  depends_on   = [google_project_service.apis]
}

resource "google_project_iam_member" "node_vm_gar_reader" {
  project = var.project_id
  role    = "roles/artifactregistry.reader"
  member  = "serviceAccount:${google_service_account.node_vm.email}"
}

resource "google_project_iam_member" "node_vm_log_writer" {
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${google_service_account.node_vm.email}"
}

# Cloud Run Explorer Runner SA (read-only secret access to RPC URL & Indexer secret)
resource "google_service_account" "explorer_runner" {
  account_id   = "anf-explorer-runner"
  display_name = "ANF Civic Blockchain Explorer Runtime (${var.environment})"
  depends_on   = [google_project_service.apis]
}

# GitHub Actions Keyless OIDC Deployer SA (pushes Explorer images & deploys Cloud Run)
resource "google_service_account" "github_deployer" {
  account_id   = "github-deployer"
  display_name = "GitHub Actions Keyless Deployer (${var.environment})"
  depends_on   = [google_project_service.apis]
}

resource "google_project_iam_member" "github_deployer_gar_writer" {
  project = var.project_id
  role    = "roles/artifactregistry.writer"
  member  = "serviceAccount:${google_service_account.github_deployer.email}"
}

resource "google_project_iam_member" "github_deployer_run_admin" {
  project = var.project_id
  role    = "roles/run.admin"
  member  = "serviceAccount:${google_service_account.github_deployer.email}"
}

resource "google_service_account_iam_member" "github_deployer_act_as_explorer" {
  service_account_id = google_service_account.explorer_runner.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.github_deployer.email}"
}

# ==============================================================================
# 2. WORKLOAD IDENTITY FEDERATION (KEYLESS GITHUB ACTIONS OIDC)
# ==============================================================================

resource "google_iam_workload_identity_pool" "github_pool" {
  workload_identity_pool_id = "github-pool"
  display_name              = "GitHub Actions OIDC Pool"
  description               = "Keyless OIDC federation locked to ${var.github_repository}"
  depends_on                = [google_project_service.apis]
}

resource "google_iam_workload_identity_pool_provider" "github_provider" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github_pool.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-provider"
  display_name                       = "GitHub OIDC Provider"

  attribute_mapping = {
    "google.subject"        = "assertion.sub"
    "attribute.actor"       = "assertion.actor"
    "attribute.repository"  = "assertion.repository"
    "attribute.ref"         = "assertion.ref"
    "attribute.environment" = "assertion.environment"
  }

  # Strictly restrict OIDC token exchange to the Foundation repo, protected branch, and GitHub environment
  attribute_condition = "assertion.repository == '${var.github_repository}' && assertion.ref == '${local.github_allowed_ref}' && assertion.environment == '${local.github_allowed_env}'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account_iam_member" "github_wif_binding" {
  service_account_id = google_service_account.github_deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github_pool.name}/attribute.repository/${var.github_repository}"
}

# ==============================================================================
# 3. COMPUTE ENGINE VM, STATIC IP, PROTECTED CHAIN DISK & DAILY SNAPSHOTS
# ==============================================================================

resource "google_compute_address" "node_ip" {
  name       = "${var.vm_name}-ip"
  region     = var.region
  depends_on = [google_project_service.apis]
}

# Protected Persistent Disk backing /var/lib/hao-chain (Substrate RocksDB + Co-located Postgres 16)
resource "google_compute_disk" "chain_data" {
  name       = "${var.vm_name}-chain-data"
  type       = var.chain_disk_type
  zone       = var.zone
  size       = var.chain_disk_size_gb
  labels     = local.common_labels
  depends_on = [google_project_service.apis]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_compute_resource_policy" "chain_daily_snapshot" {
  name       = "${var.vm_name}-chain-daily-snap"
  region     = var.region
  depends_on = [google_project_service.apis]

  snapshot_schedule_policy {
    schedule {
      daily_schedule {
        days_in_cycle = 1
        start_time    = "04:00"
      }
    }

    retention_policy {
      max_retention_days    = var.snapshot_retention_days
      on_source_disk_delete = "KEEP_AUTO_SNAPSHOTS"
    }

    snapshot_properties {
      labels            = local.common_labels
      storage_locations = [var.region]
    }
  }
}

resource "google_compute_disk_resource_policy_attachment" "chain_snapshot_attach" {
  name = google_compute_resource_policy.chain_daily_snapshot.name
  disk = google_compute_disk.chain_data.name
  zone = var.zone
}

resource "google_compute_instance" "hao_node" {
  name                      = var.vm_name
  machine_type              = var.machine_type
  zone                      = var.zone
  # Do NOT attach default "http-server"/"https-server" tags (which open 80/443 to 0.0.0.0/0).
  tags                      = [local.network_tag]
  labels                    = local.common_labels
  allow_stopping_for_update = true
  depends_on                = [google_project_service.apis]

  shielded_instance_config {
    enable_secure_boot          = true
    enable_vtpm                 = true
    enable_integrity_monitoring = true
  }

  metadata = {
    enable-oslogin         = "TRUE"
    block-project-ssh-keys = "TRUE"
  }

  boot_disk {
    initialize_params {
      image = "ubuntu-os-cloud/ubuntu-2404-lts-amd64"
      size  = var.boot_disk_size_gb
      type  = "pd-balanced"
    }
  }

  attached_disk {
    source      = google_compute_disk.chain_data.id
    device_name = "hao-chain-data"
    mode        = "READ_WRITE"
  }

  network_interface {
    network = "default"
    access_config {
      nat_ip = google_compute_address.node_ip.address
    }
  }

  # Idempotent VM bootstrap: mount protected chain disk, install Docker + Nginx + Certbot
  metadata_startup_script = <<-EOT
    #!/usr/bin/env bash
    set -euo pipefail
    DEVICE="/dev/disk/by-id/google-hao-chain-data"
    MOUNT_POINT="/var/lib/hao-chain"

    if [ -b "$DEVICE" ]; then
      if ! blkid "$DEVICE" >/dev/null 2>&1; then
        mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0,discard "$DEVICE"
      fi
      mkdir -p "$MOUNT_POINT"
      if ! mountpoint -q "$MOUNT_POINT"; then
        mount -o discard,defaults "$DEVICE" "$MOUNT_POINT"
      fi
      if ! grep -q "$MOUNT_POINT" /etc/fstab; then
        UUID=$(blkid -s UUID -o value "$DEVICE")
        echo "UUID=$UUID $MOUNT_POINT ext4 discard,defaults,nofail 0 2" >> /etc/fstab
      fi
      mkdir -p "$MOUNT_POINT/chain" "$MOUNT_POINT/postgres"
      chmod 755 "$MOUNT_POINT"
      chmod 775 "$MOUNT_POINT/chain"
    fi

    # Install Docker CE, Nginx, and unattended security upgrades if not already installed
    if ! command -v docker >/dev/null 2>&1; then
      export DEBIAN_FRONTEND=noninteractive
      apt-get update
      apt-get install -y --no-install-recommends ca-certificates curl gnupg nginx unattended-upgrades
      dpkg-reconfigure -f noninteractive unattended-upgrades || true
      install -m 0755 -d /etc/apt/keyrings /etc/ssl/cloudflare
      chmod 700 /etc/ssl/cloudflare
      curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
      chmod a+r /etc/apt/keyrings/docker.gpg
      echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
        > /etc/apt/sources.list.d/docker.list
      apt-get update
      apt-get install -y --no-install-recommends docker-ce docker-ce-cli containerd.io docker-compose-plugin
      systemctl enable --now docker nginx
    fi
  EOT

  service_account {
    email  = google_service_account.node_vm.email
    scopes = ["cloud-platform"]
  }

  resource_policies = var.enable_qa_schedule ? [google_compute_resource_policy.qa_schedule[0].id] : []

  lifecycle {
    ignore_changes = [metadata_startup_script]
  }
}

# Optional QA Instance Schedule (Mon-Fri 08:00-20:00 America/New_York) — cuts QA compute ~64%
resource "google_project_iam_member" "compute_system_instance_scheduler" {
  count      = var.enable_qa_schedule ? 1 : 0
  project    = var.project_id
  role       = "roles/compute.instanceAdmin.v1"
  member     = "serviceAccount:service-${data.google_project.current.number}@compute-system.iam.gserviceaccount.com"
  depends_on = [google_project_service.apis]
}

resource "google_compute_resource_policy" "qa_schedule" {
  count       = var.enable_qa_schedule ? 1 : 0
  name        = "${var.vm_name}-business-hours"
  region      = var.region
  description = "Auto-start QA VM Mon-Fri 08:00 and auto-stop 20:00 America/New_York"
  depends_on  = [google_project_service.apis, google_project_iam_member.compute_system_instance_scheduler]

  instance_schedule_policy {
    vm_start_schedule {
      schedule = "0 8 * * 1-5"
    }
    vm_stop_schedule {
      schedule = "0 20 * * 1-5"
    }
    time_zone = "America/New_York"
  }
}

# ==============================================================================
# 4. VPC FIREWALL RULES (CLOUDFLARE-ONLY HTTPS :443 + IAP SSH :22; PORT 80 CLOSED)
# ==============================================================================

resource "google_compute_firewall" "allow_http_https" {
  name       = "${var.vm_name}-allow-web"
  network    = "default"
  depends_on = [google_project_service.apis]

  allow {
    protocol = "tcp"
    ports    = ["443"]
  }

  # Strictly restrict HTTPS origin ingress to Cloudflare proxy IPv4 ranges (prevents origin-IP bypass)
  source_ranges = local.cloudflare_ipv4_cidrs
  target_tags   = [local.network_tag]
}

resource "google_compute_firewall" "allow_iap_ssh" {
  name       = "${var.vm_name}-allow-iap-ssh"
  network    = "default"
  depends_on = [google_project_service.apis]

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }

  # Google Identity-Aware Proxy (IAP) range only — SSH port 22 never open to 0.0.0.0/0
  source_ranges = ["35.235.240.0/20"]
  target_tags   = [local.network_tag]
}

# ==============================================================================
# 5. ARTIFACT REGISTRY & SECRET MANAGER
# ==============================================================================

resource "google_artifact_registry_repository" "hao_registry" {
  location               = var.region
  repository_id          = var.artifact_repo_id
  description            = "Aequitas Nexus Foundation Docker images (${var.environment})"
  format                 = "DOCKER"
  labels                 = local.common_labels
  cleanup_policy_dry_run = false
  depends_on             = [google_project_service.apis]

  cleanup_policies {
    id     = "delete-untagged-7d"
    action = "DELETE"
    condition {
      tag_state  = "UNTAGGED"
      older_than = "604800s"
    }
  }

  cleanup_policies {
    id     = "delete-old-tagged-14d"
    action = "DELETE"
    condition {
      tag_state  = "TAGGED"
      older_than = "1209600s"
    }
  }

  cleanup_policies {
    id     = "keep-latest-10"
    action = "KEEP"
    most_recent_versions {
      keep_count = 10
    }
  }
}

resource "google_secret_manager_secret" "indexer_secret" {
  secret_id  = "anf-indexer-secret"
  labels     = local.common_labels
  depends_on = [google_project_service.apis]

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret" "polkadot_rpc_url" {
  secret_id  = "anf-polkadot-rpc-url"
  labels     = local.common_labels
  depends_on = [google_project_service.apis]

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret" "explorer_origin_secret" {
  secret_id  = "anf-explorer-origin-secret"
  labels     = local.common_labels
  depends_on = [google_project_service.apis]

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret" "cloudflare_origin_cert" {
  secret_id  = "anf-cloudflare-origin-cert"
  labels     = local.common_labels
  depends_on = [google_project_service.apis]

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret" "cloudflare_origin_key" {
  secret_id  = "anf-cloudflare-origin-key"
  labels     = local.common_labels
  depends_on = [google_project_service.apis]

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_iam_member" "explorer_access_indexer_secret" {
  secret_id = google_secret_manager_secret.indexer_secret.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.explorer_runner.email}"
}

resource "google_secret_manager_secret_iam_member" "explorer_access_rpc_url" {
  secret_id = google_secret_manager_secret.polkadot_rpc_url.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.explorer_runner.email}"
}

resource "google_secret_manager_secret_iam_member" "explorer_access_origin_secret" {
  secret_id = google_secret_manager_secret.explorer_origin_secret.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.explorer_runner.email}"
}

resource "google_secret_manager_secret_iam_member" "node_vm_access_indexer_secret" {
  secret_id = google_secret_manager_secret.indexer_secret.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.node_vm.email}"
}

resource "google_secret_manager_secret_iam_member" "node_vm_access_cf_origin_cert" {
  secret_id = google_secret_manager_secret.cloudflare_origin_cert.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.node_vm.email}"
}

resource "google_secret_manager_secret_iam_member" "node_vm_access_cf_origin_key" {
  secret_id = google_secret_manager_secret.cloudflare_origin_key.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.node_vm.email}"
}

# ==============================================================================
# 6. DEDICATED PRIVATE VALIDATOR NODE (SEPARATED FROM PUBLIC RPC/INDEXER SENTRY)
# ==============================================================================
# Enabled when var.enable_dedicated_validator = true (default: true in prod, false in qa).
# Holds Aura/GRANDPA block-signing keys on a private-only VM with:
#   - NO external IP address (outbound updates via Cloud NAT only; SSH via IAP only)
#   - NO Secret Manager access (minimal SA: GAR reader + log writer only)
#   - NO public RPC/HTTPS ingress (strictly VPC-internal TCP 30333 P2P with sentry/peers)

resource "google_service_account" "validator_vm" {
  count        = var.enable_dedicated_validator ? 1 : 0
  account_id   = "anf-validator-vm"
  display_name = "ANF Private Validator VM (${var.environment})"
  depends_on   = [google_project_service.apis]
}

resource "google_project_iam_member" "validator_vm_gar_reader" {
  count   = var.enable_dedicated_validator ? 1 : 0
  project = var.project_id
  role    = "roles/artifactregistry.reader"
  member  = "serviceAccount:${google_service_account.validator_vm[0].email}"
}

resource "google_project_iam_member" "validator_vm_log_writer" {
  count   = var.enable_dedicated_validator ? 1 : 0
  project = var.project_id
  role    = "roles/logging.logWriter"
  member  = "serviceAccount:${google_service_account.validator_vm[0].email}"
}

resource "google_compute_disk" "validator_chain_data" {
  count      = var.enable_dedicated_validator ? 1 : 0
  name       = "${local.validator_vm_name}-chain-data"
  type       = var.chain_disk_type
  zone       = var.zone
  size       = var.validator_chain_disk_size_gb
  labels     = local.common_labels
  depends_on = [google_project_service.apis]

  lifecycle {
    prevent_destroy = true
  }
}

resource "google_compute_disk_resource_policy_attachment" "validator_snapshot_attach" {
  count = var.enable_dedicated_validator ? 1 : 0
  name  = google_compute_resource_policy.chain_daily_snapshot.name
  disk  = google_compute_disk.validator_chain_data[0].name
  zone  = var.zone
}

# Optional Cloud Router + Cloud NAT (gated by enable_validator_nat; keep false when Private Google Access is enabled)
resource "google_compute_router" "validator_nat_router" {
  count      = var.enable_dedicated_validator && var.enable_validator_nat ? 1 : 0
  name       = "${local.validator_vm_name}-router"
  region     = var.region
  network    = "default"
  depends_on = [google_project_service.apis]
}

resource "google_compute_router_nat" "validator_nat" {
  count                              = var.enable_dedicated_validator && var.enable_validator_nat ? 1 : 0
  name                               = "${local.validator_vm_name}-nat"
  router                             = google_compute_router.validator_nat_router[0].name
  region                             = var.region
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "ALL_SUBNETWORKS_ALL_IP_RANGES"
}

resource "google_compute_instance" "hao_validator" {
  count                     = var.enable_dedicated_validator ? 1 : 0
  name                      = local.validator_vm_name
  machine_type              = var.validator_machine_type
  zone                      = var.zone
  tags                      = [local.validator_network_tag]
  labels                    = merge(local.common_labels, { role = "validator" })
  allow_stopping_for_update = true
  depends_on                = [google_project_service.apis]

  shielded_instance_config {
    enable_secure_boot          = true
    enable_vtpm                 = true
    enable_integrity_monitoring = true
  }

  metadata = {
    enable-oslogin         = "TRUE"
    block-project-ssh-keys = "TRUE"
  }

  boot_disk {
    initialize_params {
      image = "ubuntu-os-cloud/ubuntu-2404-lts-amd64"
      size  = var.boot_disk_size_gb
      type  = "pd-balanced"
    }
  }

  attached_disk {
    source      = google_compute_disk.validator_chain_data[0].id
    device_name = "hao-chain-data"
    mode        = "READ_WRITE"
  }

  # Private-only network interface: NO access_config block => NO public IP address
  network_interface {
    network = "default"
  }

  metadata_startup_script = <<-EOT
    #!/usr/bin/env bash
    set -euo pipefail
    DEVICE="/dev/disk/by-id/google-hao-chain-data"
    MOUNT_POINT="/var/lib/hao-chain"

    if [ -b "$DEVICE" ]; then
      if ! blkid "$DEVICE" >/dev/null 2>&1; then
        mkfs.ext4 -m 0 -E lazy_itable_init=0,lazy_journal_init=0,discard "$DEVICE"
      fi
      mkdir -p "$MOUNT_POINT"
      if ! mountpoint -q "$MOUNT_POINT"; then
        mount -o discard,defaults "$DEVICE" "$MOUNT_POINT"
      fi
      if ! grep -q "$MOUNT_POINT" /etc/fstab; then
        UUID=$(blkid -s UUID -o value "$DEVICE")
        echo "UUID=$UUID $MOUNT_POINT ext4 discard,defaults,nofail 0 2" >> /etc/fstab
      fi
      mkdir -p "$MOUNT_POINT/chain"
      chown -R 10001:10001 "$MOUNT_POINT/chain"
      chmod 750 "$MOUNT_POINT/chain"
    fi

    if ! command -v docker >/dev/null 2>&1; then
      export DEBIAN_FRONTEND=noninteractive
      apt-get update
      apt-get install -y --no-install-recommends ca-certificates curl gnupg unattended-upgrades
      dpkg-reconfigure -f noninteractive unattended-upgrades || true
      install -m 0755 -d /etc/apt/keyrings
      curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
      chmod a+r /etc/apt/keyrings/docker.gpg
      echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
        > /etc/apt/sources.list.d/docker.list
      apt-get update
      apt-get install -y --no-install-recommends docker-ce docker-ce-cli containerd.io docker-compose-plugin
      systemctl enable --now docker
    fi
  EOT

  service_account {
    email  = google_service_account.validator_vm[0].email
    scopes = ["cloud-platform"]
  }

  lifecycle {
    ignore_changes = [metadata_startup_script]
  }
}

resource "google_compute_firewall" "allow_validator_iap_ssh" {
  count      = var.enable_dedicated_validator ? 1 : 0
  name       = "${local.validator_vm_name}-allow-iap-ssh"
  network    = "default"
  depends_on = [google_project_service.apis]

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }

  source_ranges = ["35.235.240.0/20"]
  target_tags   = [local.validator_network_tag]
}

resource "google_compute_firewall" "allow_internal_p2p" {
  count      = var.enable_dedicated_validator ? 1 : 0
  name       = "${local.validator_vm_name}-allow-vpc-p2p"
  network    = "default"
  depends_on = [google_project_service.apis]

  allow {
    protocol = "tcp"
    ports    = ["30333"]
  }

  # Strictly VPC-internal Substrate P2P between Foundation validator(s) and RPC/Sentry node(s)
  source_tags = [local.network_tag, local.validator_network_tag]
  target_tags = [local.network_tag, local.validator_network_tag]
}
