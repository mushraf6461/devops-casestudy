variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "us-east-1"
}

variable "bucket_name" {
  description = "S3 bucket name for CSV storage"
  type        = string
  default     = "spidersilk-csv-store"
}

variable "environment" {
  description = "Environment tag"
  type        = string
  default     = "production"
}
