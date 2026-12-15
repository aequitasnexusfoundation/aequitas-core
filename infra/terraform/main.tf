locals {
  network_tag = "hao-node-${var.environment}"
  common_labels = {
    app         = "hao-gov"
    environment = var.environment
    managed_by  = "terraform"
  }
}

# 1. Static External IP (attached to the single baseline VM — $0 incremental when imported)
resource "google_compute_address" "node_ip" {
  name   = "${var.vm_name}-ip"
  region = var.region
}

# 2. Dedicated Persistent Disk for Substrate Chain State (/var/lib/hao-chain)
# Protected with prevent_destroy so VM rebuilds or terraform destroy NEVER wipe chain state.
resource "google_compute_disk" "chain_data" {
  name   = "${var.vm_name}-chain-data"
  type   = var.chain_disk_type
  zone   = var.zone
  size   = var.chain_disk_size_gb
  labels = local.common_labels

  lifecycle {
    prevent_destroy = true
  }
}

# 3. Automated Daily GCP Snapshot Schedule (~$0.10-$0.30/mo for compressed incremental snapshots)
resource "google_compute_resource_policy" "chain_daily_snapshot" {
  name   = "${var.vm_name}-chain-daily-snap"
  region = var.region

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

# 4. Single Baseline Compute Engine VM (runs decoupled solochain-node + subsquid-indexer containers)
resource "google_compute_instance" "hao_node" {
  name                      = var.vm_name
  machine_type              = var.machine_type
  zone                      = var.zone
  tags                      = [local.network_tag, "http-server", "https-server"]
  labels                    = local.common_labels
  allow_stopping_for_update = true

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

  # Idempotent mount of dedicated chain data disk to /var/lib/hao-chain on boot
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
      chmod -R 775 "$MOUNT_POINT" || true
    fi
  EOT

  service_account {
    scopes = ["cloud-platform"]
  }
}

# 5. Free VPC Firewall Rules (HTTPS/HTTP for Nginx reverse proxy; SSH via GCP IAP only)
resource "google_compute_firewall" "allow_http_https" {
  name    = "${var.vm_name}-allow-web"
  network = "default"

  allow {
    protocol = "tcp"
    ports    = ["80", "443"]
  }

  source_ranges = ["0.0.0.0/0"]
  target_tags   = [local.network_tag]
}

resource "google_compute_firewall" "allow_iap_ssh" {
  name    = "${var.vm_name}-allow-iap-ssh"
  network = "default"

  allow {
    protocol = "tcp"
    ports    = ["22"]
  }

  # Google Identity-Aware Proxy (IAP) IP range for secure gcloud compute ssh
  source_ranges = ["35.235.240.0/20"]
  target_tags   = [local.network_tag]
}

# 6. Artifact Registry Docker Repository (holds decoupled hao-solochain-node & hao-subsquid-indexer images)
resource "google_artifact_registry_repository" "hao_registry" {
  location      = var.region
  repository_id = var.artifact_repo_id
  description   = "HAO Gov Docker images (${var.environment})"
  format        = "DOCKER"
  labels        = local.common_labels
}

# 7. GCP Secret Manager (Free Tier: <= 6 active secret versions) for Nginx/WebApp shared indexer secret
resource "google_secret_manager_secret" "indexer_secret" {
  secret_id = "hao-indexer-secret-${var.environment}"
  labels    = local.common_labels

  replication {
    auto {}
  }
}
