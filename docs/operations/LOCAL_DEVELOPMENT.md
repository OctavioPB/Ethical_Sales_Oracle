# Local Development

How to run and change ESO on your own machine. For the two-minute demo, see [Run it](../../README.md#run-it).

## Prerequisites

| Tool           | Minimum version                  | Purpose                                                       |
| -------------- | -------------------------------- | ------------------------------------------------------------- |
| Docker Desktop | 4.x                              | Runs the entire dev stack                                     |
| Docker Compose | v2 (bundled with Docker Desktop) | Orchestrates all services                                     |
| Node.js        | 20 LTS                           | Running tests and linting locally (not needed to run the app) |
| pnpm           | 9                                | Package manager — `npm install -g pnpm`                       |
| Python         | 3.11                             | NLP engine and Airflow DAG development only                   |

> **Note:** Node.js and Python are only required if you want to run tests or lint locally. The application itself (API + dashboard) runs inside Docker containers.

## Set-up

### 1. Clone and install

```bash
git clone https://github.com/OctavioPB/Ethical_Sales_Oracle.git
cd Ethical_Sales_Oracle
```

Install Node.js dependencies (needed for local tests and linting; not required to run the app):

```bash
pnpm install
```

Install Python dependencies inside a virtual environment (needed for NLP engine and Airflow DAG development):

```bash
# Windows
python -m venv .venv
.venv\Scripts\activate

# macOS / Linux
python -m venv .venv
source .venv/bin/activate
```

```bash
pip install -r requirements-dev.txt
python -m spacy download en_core_web_sm   # for tests
python -m spacy download es_core_news_sm
python -m spacy download en_core_web_lg   # for production services
python -m spacy download es_core_news_lg
```

> The venv must be activated in every new terminal before running `pytest` or any Python service locally.

### 2. Configure environment variables

```powershell
# Windows (PowerShell)
Copy-Item .env.example .env

# macOS / Linux
cp .env.example .env
```

Edit `.env`. The minimum required for demo mode is nothing — the demo token bypass handles auth. For a fully wired environment with Auth0 and Claude:

- `ANTHROPIC_API_KEY` — from [console.anthropic.com](https://console.anthropic.com)
- `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_AUDIENCE` — from your Auth0 tenant

### 3. Start the full stack

```bash
docker compose up -d
```

This single command starts every required service in dependency order:

| Service    | Port     | Description                                    |
| ---------- | -------- | ---------------------------------------------- |
| Dashboard  | **5173** | React frontend — open this in your browser     |
| API        | **3001** | Express + Socket.io REST and WebSocket server  |
| PostgreSQL | 5432     | TimescaleDB with schema and demo seed data     |
| Kafka      | 9092     | Event broker (Zookeeper + broker + topic init) |

Wait for all services to be healthy:

```bash
docker compose ps
```

### 4. Optional service profiles

Airflow and developer tooling are disabled by default to keep startup fast. Enable them with profiles:

```bash
# Kafka UI (http://localhost:8082) + Schema Registry (http://localhost:8081)
docker compose --profile extras up -d

# Airflow (http://localhost:8080 — admin / admin)
docker compose --profile airflow up -d

# Everything
docker compose --profile extras --profile airflow up -d
```

The Airflow image takes several GB, because it contains the speech and language libraries. After pulling changes to it, add `--build` to the command. Before you run `eso_stt_v1`, set these in `.env`:

- `HF_TOKEN`: a Hugging Face read token. Accept the terms of [speaker-diarization-3.1](https://huggingface.co/pyannote/speaker-diarization-3.1) and [segmentation-3.0](https://huggingface.co/pyannote/segmentation-3.0) with the same account first.
- `WHISPER_MODEL`: use `base` or `small` without a GPU. `large-v3` is too slow for the 5-minute task limit.
- `ANTHROPIC_API_KEY`: optional. Without it, calls are scored by the rules only.

### 5. Monitoring stack (optional)

```powershell
# Windows (PowerShell)
docker compose `
  -f infra/docker/docker-compose.monitoring.yml `
  up -d

# macOS / Linux
docker compose \
  -f infra/docker/docker-compose.monitoring.yml \
  up -d
```

Adds Prometheus (`:9090`), Alertmanager (`:9093`), and Grafana (`:3000`, default password: `eso_grafana_dev`).

### 6. Reporting models — dbt (optional)

The dbt project in `analytics/` builds `fct_rule_precision`, `fct_desk_risk_daily` and `fct_detection_quality` in the `analytics` schema. The `eso_analytics_v1` DAG runs it daily once unpaused in Airflow. To run it by hand:

```bash
# Only if your database volume predates the analytics role:
docker compose exec postgres psql -U eso -d eso -f /docker-entrypoint-initdb.d/03_analytics_role.sql

python -m venv .venv-dbt                       # separate from .venv
source .venv-dbt/bin/activate                  # Windows: .venv-dbt\Scripts\activate
pip install -r analytics/requirements.txt
export ESO_ANALYTICS_DB_PASSWORD=eso_analytics_dev_secret   # PowerShell: $env:ESO_ANALYTICS_DB_PASSWORD = "..."
cd analytics && dbt build
```

See [ADR-003](../adr/ADR-003-dbt-reporting-layer.md) for scope and privacy rules.

### 7. Upgrade an existing database

Init scripts run only when the database volume is empty. After pulling a change that adds a script numbered `04` or higher, apply it to your existing database **before** starting the new code (needs `psql`; safe to run again):

```bash
DATABASE_URL=postgresql://eso:eso_dev_secret@localhost:5432/eso bash infra/docker/postgres/migrate.sh
```

### 8. Inject a test score (optional)

With `NODE_ENV=staging` or `NODE_ENV=test`, a score injection endpoint is available. It requires a supervisor token. The demo token below works only with `NODE_ENV=test`; on staging, use a real one:

```powershell
# Windows (PowerShell)
Invoke-RestMethod -Method Post http://localhost:3001/api/test/inject-score `
  -Headers @{ Authorization = "Bearer eso-demo-supervisor-2026" } `
  -ContentType "application/json" `
  -Body '{"callId":"00000000-0000-0000-0000-000000000001","score":88,"deterministicScore":80,"llmScore":88,"eventCount":2,"agentId":"agent-01"}'

# macOS / Linux
curl -X POST http://localhost:3001/api/test/inject-score \
  -H "Authorization: Bearer eso-demo-supervisor-2026" \
  -H "Content-Type: application/json" \
  -d '{"callId":"00000000-0000-0000-0000-000000000001","score":88,"deterministicScore":80,"llmScore":88,"eventCount":2,"agentId":"agent-01"}'
```

## Common Docker Compose Commands

```bash
docker compose up -d              # start all services in background
docker compose up -d --build      # rebuild API/dashboard images then start
docker compose ps                 # show service status
docker compose logs -f api        # tail API logs
docker compose logs -f dashboard  # tail Vite dev server logs
docker compose restart api        # restart a single service
docker compose down               # stop everything, keep volumes (data persists)
docker compose down -v            # stop everything and wipe all data
```

### Hot reload

Source code is bind-mounted into the containers:

- Changes to `api/src/**` are picked up immediately by `tsx watch`
- Changes to `dashboard/src/**` are picked up immediately by Vite HMR

No container restart is needed for source changes. Restart is only needed after adding new npm packages (run `docker compose up -d --build`).

## Environment variables

[.env.example](../../.env.example) lists the settings with safe development values. These are the ones the code reads:

| Variable                                                                           | Used by       | Notes                                                                                  |
| ---------------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                     | API, pipeline |                                                                                        |
| `DB_POOL_MAX`                                                                      | Pipeline      | Default 10                                                                             |
| `KAFKA_BROKERS`                                                                    | All services  | The API does not start without Kafka                                                   |
| `KAFKA_CONSUMER_GROUP`, `CHUNK_DURATION_MS`                                        | Ingestion     | Chunks last 15 seconds by default                                                      |
| `STT_PROVIDER`                                                                     | Pipeline      | `whisper` or `azure`. Azure sends call audio to Microsoft and works in US English only |
| `AZURE_STT_KEY`, `WHISPER_MODEL`, `HF_TOKEN`                                       | Pipeline      | `HF_TOKEN` is needed for speaker separation                                            |
| `ANTHROPIC_API_KEY`, `LLM_MODEL`, `LLM_PROMPT_VERSION`                             | Pipeline      | Without a key, calls are scored by the rules only                                      |
| `SPACY_MODEL`, `SPACY_MODEL_ES`                                                    | Pipeline      | Language models for redaction and rules                                                |
| `AUDIO_RETENTION_DAYS`, `TRANSCRIPT_RETENTION_YEARS`                               | Retention     |                                                                                        |
| `ESO_ANALYTICS_DB_HOST`, `ESO_ANALYTICS_DB_PASSWORD`                               | dbt           |                                                                                        |
| `PORT`, `NODE_ENV`, `CLIENT_ORIGIN`                                                | API           | `NODE_ENV` decides whether the demo sign-in and sample calls are available             |
| `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`                                                   | API           | Not needed for the demo                                                                |
| `VITE_API_URL`, `VITE_AUTH0_DOMAIN`, `VITE_AUTH0_CLIENT_ID`, `VITE_AUTH0_AUDIENCE` | Dashboard     | Not needed for the demo                                                                |

`RISK_SCORE_THRESHOLD_HIGH`, `RISK_SCORE_THRESHOLD_CRITICAL`, `TIMESCALE_ENABLED` and the `NEXT_PUBLIC_*` variables
are in `.env.example`, but no code reads them. Changing them has no effect.

Never commit real credentials. Git ignores `.env`, and CI scans every push for secrets.

## Demo sign-in

**Try demo** appears only on the development server, not in built versions of the dashboard. It signs you in as a
supervisor with a fixed token that the API accepts only when `NODE_ENV` is `development` or `test`. The compliance
pages (**Reviews**, **Reports**) need a real Auth0 account with the `compliance` role, set in the custom claim
`https://eso.internal/role`.

## Airflow DAGs

| DAG                      | Schedule                                   | Purpose                                                                          |
| ------------------------ | ------------------------------------------ | -------------------------------------------------------------------------------- |
| `eso_stt_v1`             | Started by hand or through the Airflow API | Transcribes, redacts and scores one finished call                                |
| `eso_llm_rescore_v1`     | Every 15 minutes                           | Adds the model score to calls scored by rules only                               |
| `eso_data_retention_v1`  | Daily 02:00 UTC                            | Requests audio deletion after 30 days; anonymises transcripts after 7 years      |
| `eso_review_sampling_v1` | Daily 02:30 UTC                            | Picks calls for review ([ADR-006](../adr/ADR-006-call-reviews-and-miss-rate.md)) |
| `eso_analytics_v1`       | Daily 03:00 UTC                            | Builds the dbt reports                                                           |

New DAGs start paused. Turn them on in the Airflow interface.

## Tests

```bash
# All Node.js tests (API + dashboard unit tests + RBAC audit)
pnpm test

# Python unit tests (NLP engine, PII redactor, phrase matcher)
pytest tests/unit/ -v

# Compliance regression (5 mis-selling scripts must score >= 86)
pytest tests/regression/ -v

# E2E tests (requires running stack)
pnpm test:e2e

# Load test (requires k6 and a staging environment)
# Windows (PowerShell)
k6 run tests/load/k6_load_test.js `
  --env BASE_URL=http://localhost:3001 `
  --env SUPERVISOR_TOKEN=<token>

# macOS / Linux
k6 run tests/load/k6_load_test.js \
  --env BASE_URL=http://localhost:3001 \
  --env SUPERVISOR_TOKEN=<token>
```
