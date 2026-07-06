# DevOps Case Study — SOH CSV Processor

**Muhammad Musharaf K**

A complete DevOps solution covering application development, Kubernetes infrastructure, CI tooling, Helm packaging, Ansible configuration management, and S3 storage with Glacier lifecycle.

---

## Architecture Overview

```
Internet
    │
    ▼
[K8s Service : LoadBalancer :80]
    │
    ▼
[Pod]
  ├── initContainer: copy-static  ──► emptyDir volume (CSS/JS)
  ├── container: nginx:1.25       ◄── emptyDir (static files)
  │     └── proxy_pass localhost:5000 for dynamic routes
  └── container: Flask app :5000
        └── boto3 ──► S3 (processed CSVs)
                         └── Lifecycle: S3 → S3-IA → Glacier → Deep Archive
```

**Cluster (kops on AWS)**
```
Master IG          → t3.medium, on-demand, us-east-1a
Nodes On-Demand IG → t3.large, min 2 / max 5
Nodes Spot IG      → c5.large, min 0 / max 10, taint: node-lifecycle=spot
Nodes Mixed IG     → t3.large/xlarge + m5.large/xlarge, 1 OD base + rest spot
Cluster Autoscaler → auto-discovery via ASG tags, deployed on master
```

---

## Repository Structure

```
devops-casestudy/
├── app/                    # Python Flask web application
│   ├── app.py
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── templates/index.html
│   └── static/{css,js}
├── kops/                   # Cluster & instance group configs
│   ├── cluster.yaml
│   ├── ig-masters.yaml
│   ├── ig-nodes-ondemand.yaml
│   ├── ig-nodes-spot.yaml
│   ├── ig-nodes-mixed.yaml
│   └── cluster-autoscaler.yaml
├── k8s/                    # Raw Kubernetes manifests
│   ├── configmap-app.yaml
│   ├── configmap-nginx.yaml
│   ├── deployment.yaml     # Nginx + app pod, emptyDir shared volume
│   ├── service.yaml
│   └── hpa.yaml
├── helm/csv-app/           # Helm chart (multi-environment)
│   ├── Chart.yaml
│   ├── values.yaml         # dev defaults
│   ├── values-staging.yaml
│   ├── values-prod.yaml
│   └── templates/
├── ansible/                # Configuration management
│   ├── playbook.yaml
│   ├── inventory/
│   └── roles/app-config/
└── terraform/              # S3 bucket + Glacier lifecycle
    ├── main.tf
    ├── variables.tf
    └── outputs.tf
```

---

## Local Setup (Minikube)

### Prerequisites

```bash
minikube start --cpus=2 --memory=4096
docker login
```

### 1. Build & push the Docker image

```bash
cd app
docker build -t muhammadmusharaf/csv-app:latest .
docker push muhammadmusharaf/csv-app:latest
```

### 2. Deploy with Helm (dev)

```bash
helm upgrade --install csv-app ./helm/csv-app \
  --namespace csv-app --create-namespace \
  -f ./helm/csv-app/values.yaml
```

### 3. Access the app

```bash
minikube service csv-app -n csv-app
```

### 4. Deploy staging / prod

```bash
# Staging
helm upgrade --install csv-app-staging ./helm/csv-app \
  --namespace csv-app-staging --create-namespace \
  -f ./helm/csv-app/values.yaml \
  -f ./helm/csv-app/values-staging.yaml

# Production
helm upgrade --install csv-app-prod ./helm/csv-app \
  --namespace csv-app-prod --create-namespace \
  -f ./helm/csv-app/values.yaml \
  -f ./helm/csv-app/values-prod.yaml
```

---

## kops Cluster Setup (AWS)

```bash
export KOPS_STATE_STORE=s3://spidersilk-kops-state
export NAME=casestudy.k8s.local

# Create state bucket
aws s3 mb $KOPS_STATE_STORE --region us-east-1

# Apply cluster + instance group configs
kops create -f kops/cluster.yaml
kops create -f kops/ig-masters.yaml
kops create -f kops/ig-nodes-ondemand.yaml
kops create -f kops/ig-nodes-spot.yaml
kops create -f kops/ig-nodes-mixed.yaml

# Create SSH key and deploy
kops create secret --name $NAME sshpublickey admin -i ~/.ssh/id_rsa.pub
kops update cluster $NAME --yes

# Deploy cluster autoscaler
kubectl apply -f kops/cluster-autoscaler.yaml
```

---

## Terraform — S3 Bucket

```bash
cd terraform
terraform init
terraform plan -var="bucket_name=spidersilk-csv-store"
terraform apply -var="bucket_name=spidersilk-csv-store"
```

**Lifecycle policy applied to `processed/` prefix:**

| Days | Storage Class |
|------|--------------|
| 0    | S3 Standard  |
| 30   | Standard-IA  |
| 90   | Glacier IR   |
| 180  | Glacier      |
| 365  | Deep Archive |
| 2555 | Expired      |

---

## Ansible — Config Management

```bash
cd ansible
# Install collections
ansible-galaxy collection install kubernetes.core

# Run playbook (prompts for environment)
ansible-playbook playbook.yaml -i inventory/hosts.yaml

# Or pass environment directly
ansible-playbook playbook.yaml -i inventory/hosts.yaml -e "target_env=prod"
```

---

## Application — CSV Format

The app handles `soh.csv` format (no headers, 3 columns):

```
"item_id","product_name","price"
"211627629","Purple Safi Kaftan","4900.0000"
```

Columns are mapped automatically as: **Item ID**, **Product Name**, **Price (AED)**.

---

## Design Decisions

| Requirement | Implementation |
|---|---|
| Shared static files (not NFS) | `emptyDir` volume — init container copies `/app/static` at pod start |
| Nginx + app in same pod | Sidecar pattern — Nginx proxies dynamic to `localhost:5000` |
| Mixed spot/on-demand | kops `mixedInstancesPolicy` — 1 OD base, rest spot across 4 pools |
| Cluster autoscaler | Auto-discovery via ASG tags on all IGs |
| Config management | Ansible role renders and applies K8s ConfigMap + Helm values |
| Multi-environment Helm | Base `values.yaml` + per-env overlay files |
| Glacier transition | Terraform lifecycle rule with 4-tier transition on `processed/` prefix |
