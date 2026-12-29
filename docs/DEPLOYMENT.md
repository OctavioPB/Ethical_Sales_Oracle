# Production deployment

> Technical reference for [Ethical Sales Oracle](../README.md).

The production target is Kubernetes. The files are in [infra/k8s](../infra/k8s), and CI checks that they are valid.
They have not been used for a real deployment from this repository.

## Before you can deploy

- **Images:** the files name five images under `ghcr.io/your-org/`. Only the API has a production [Dockerfile](../api/Dockerfile). The dashboard, ingestion, NLP engine and risk scorer have none. Replace `your-org` with your registry.
- **Pipeline:** transcription, redaction and scoring run inside Airflow, and there are no Kubernetes files for Airflow.
- **Audio:** the ingestion service does not receive calls yet, and nothing starts `eso_stt_v1` when a call ends.
- **Audio deletion:** the retention job only publishes deletion requests. The service that stores the audio must act on them.
- **Database:** apply [migrate.sh](../infra/docker/postgres/migrate.sh) before you start new code. See [Upgrade an existing database](SETUP.md#7-upgrade-an-existing-database).
- **Approvals:** the open points in the [GDPR review](privacy/gdpr-review.md), and Compliance approval of the rule wording.

## Steps

```powershell
# 1. Create the namespace
kubectl apply -f infra/k8s/namespace.yaml

# 2. Apply the ConfigMap
kubectl apply -f infra/k8s/configmap.yaml

# 3. Bootstrap secrets (External Secrets Operator must be installed)
kubectl apply -f infra/k8s/secrets/external-secrets.yaml

# 4. Install Kafka (Bitnami Helm chart)
helm repo add bitnami https://charts.bitnami.com/bitnami

# Windows (PowerShell)
helm upgrade --install eso-kafka bitnami/kafka `
  -n eso-production -f infra/k8s/kafka/helm-values.yaml

# macOS / Linux
# helm upgrade --install eso-kafka bitnami/kafka \
#   -n eso-production -f infra/k8s/kafka/helm-values.yaml

# 5. Deploy services
kubectl apply -f infra/k8s/api/
kubectl apply -f infra/k8s/dashboard/
kubectl apply -f infra/k8s/nlp-engine/
kubectl apply -f infra/k8s/risk-scorer/
kubectl apply -f infra/k8s/ingestion/

# 6. Blue/green deployments (requires Argo Rollouts controller)
kubectl argo rollouts promote eso-api   # manual promotion to cut production traffic
```

The API uses Argo Rollouts blue/green: new pods must pass readiness checks before traffic is cut over, and the previous version is kept running for 5 minutes post-promotion for instant rollback.

All credentials are managed by HashiCorp Vault via the External Secrets Operator. See [`infra/vault/eso-policy.hcl`](../infra/vault/eso-policy.hcl) for the least-privilege Vault policy.

## Next

[Security checks in CI](security/CI_CHECKS.md) · [Targets and their state](ARCHITECTURE.md#targets) · [Incident response](runbook/incident-response.md)
