terraform {
  required_version = ">= 1.6.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 5.40"
    }
  }

  # Optional: uncomment to store Terraform state in a private GCS bucket (~$0.00/mo)
  # backend "gcs" {
  #   bucket = "hao-gov-tf-state"
  #   prefix = "solochain-stack"
  # }
}

provider "google" {
  project = var.project_id
  region  = var.region
  zone    = var.zone
}
