terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# ── S3 Bucket ──────────────────────────────────────────────────────────────
resource "aws_s3_bucket" "csv_store" {
  bucket = var.bucket_name

  tags = {
    Name        = var.bucket_name
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

resource "aws_s3_bucket_versioning" "csv_store" {
  bucket = aws_s3_bucket.csv_store.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "csv_store" {
  bucket = aws_s3_bucket.csv_store.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "csv_store" {
  bucket                  = aws_s3_bucket.csv_store.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ── Lifecycle: Standard → Standard-IA → Glacier → Deep Archive ────────────
resource "aws_s3_bucket_lifecycle_configuration" "csv_store" {
  bucket = aws_s3_bucket.csv_store.id

  rule {
    id     = "processed-csv-glacier-transition"
    status = "Enabled"

    filter {
      prefix = "processed/"
    }

    # Day 30: move to Standard-IA (infrequent access, cheaper)
    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }

    # Day 90: move to Glacier Instant Retrieval
    transition {
      days          = 90
      storage_class = "GLACIER_IR"
    }

    # Day 180: move to Glacier Flexible Retrieval (cheaper, slower)
    transition {
      days          = 180
      storage_class = "GLACIER"
    }

    # Day 365: move to Deep Archive (lowest cost)
    transition {
      days          = 365
      storage_class = "DEEP_ARCHIVE"
    }

    # Day 2555 (~7 years): expire objects
    expiration {
      days = 2555
    }

    # Clean up incomplete multipart uploads after 7 days
    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  rule {
    id     = "expire-old-versions"
    status = "Enabled"

    filter {
      prefix = "processed/"
    }

    noncurrent_version_transition {
      noncurrent_days = 30
      storage_class   = "GLACIER"
    }

    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }
}
