# Architecture

> Technical reference for [Ethical Sales Oracle](../README.md).

## How it works

```mermaid
flowchart LR
    A[Call audio] -.->|not connected yet| B[Ingestion<br/>15 s chunks]
    B --> K[(Kafka)]
    K --> S[Speech to text<br/>+ speaker separation]
    subgraph DAG[Airflow, after the call ends]
        S --> R[Redaction]
        R --> N[Rules]
        N --> L[Claude score]
    end
    L --> P[(PostgreSQL<br/>TimescaleDB)]
    L --> K2[(Kafka<br/>scores and events)]
    K2 --> API[API]
    P --> API
    API <-->|WebSocket + REST| W[Dashboard]
    P --> D[dbt reports]
```

After a call ends, the Airflow pipeline transcribes it, separates the speakers, removes personal data, applies the
rules and asks Claude for a score. The results go to PostgreSQL and Kafka, and the dashboard shows them.

### Risk score scale

| Range  | Level    | Expected action                   |
| ------ | -------- | --------------------------------- |
| 0–30   | Low      | None                              |
| 31–60  | Medium   | Review the call                   |
| 61–85  | High     | Supervisor reviews it soon        |
| 86–100 | Critical | Supervisor acts on the call first |

### What it detects

Twelve rules, in English and Spanish. The wording still needs Compliance approval.

| Category            | Rules          | Severity                   | Points per finding | Example                              |
| ------------------- | -------------- | -------------------------- | ------------------ | ------------------------------------ |
| Prohibited promises | `PP-001`–`004` | Critical; `PP-004` is High | 30                 | "guaranteed return", "zero risk"     |
| Pressure tactics    | `PT-001`–`004` | High                       | 20                 | False urgency or scarcity            |
| Missing disclaimers | `MD-001`–`004` | High                       | 12                 | A required risk warning was not said |

Points add up to a maximum of 100. A call that breaks a Critical rule scores at least 61 (High), even if the agent
also gave every required warning. The rules ignore customers' questions and sentences that deny the claim
("this is not a guaranteed return"). They also ignore customers' statements ("I cannot lose money"), but only when the
wording of the call supports the speaker labels. A warning that the agent denies or skips ("you do not need independent
advice") does not count as given. A fourth category, off-script product claims, is
[planned](adr/ADR-011-product-claim-checking.md): no rule detects it today.

## Guarantees

| Rule                                               | How it is enforced                                                                                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The language model can raise a score, not lower it | The final score is the higher of the rule score and the model score                                                                                                          |
| A call is still scored if the model is down        | The rule score is published and marked as such; a job adds the model score later                                                                                             |
| Transcripts are redacted before storage            | Names, phones, emails, accounts, national IDs and birth dates are replaced before any database write. [Some data can still get through](privacy/gdpr-review.md#known-limits) |
| Every model call can be audited                    | Prompt and response hashes are stored, with the prompt version ([ADR-002](adr/ADR-002-llm-prompt-versioning.md))                                                             |
| Rules are readable by compliance staff             | Phrases live in [YAML files](../services/nlp-engine/rules), not in code                                                                                                      |
| Known mis-selling scripts must score critical      | Five scripts must score 86 or more, or CI fails                                                                                                                              |
| Reviewers judge without seeing ESO's opinion       | The review API leaves out the score, the alerts and the reason a call was picked                                                                                             |
| Each role sees only what it needs                  | Every data endpoint checks the role; [a test covers each boundary](security/rbac-matrix.md)                                                                                  |

## Main decisions

| Decision                                | Reason                                                    | Record                                               |
| --------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------- |
| Self-hosted Whisper by default          | Call audio stays in-house. Azure is an option             | [ADR-001](adr/ADR-001-stt-provider.md)               |
| Versioned prompts                       | A past score can be traced to the prompt that produced it | [ADR-002](adr/ADR-002-llm-prompt-versioning.md)      |
| dbt for reports, with a restricted role | Reports are tested, and cannot read transcripts           | [ADR-003](adr/ADR-003-dbt-reporting-layer.md)        |
| Rules look at who speaks and at denials | Matching phrases alone flagged compliant sentences        | [ADR-005](adr/ADR-005-context-aware-rules.md)        |
| Random call reviews                     | Flags show only wrong alerts, never missed violations     | [ADR-006](adr/ADR-006-call-reviews-and-miss-rate.md) |

**Where data goes:** with Whisper, audio and full transcripts stay in-house. The agent's redacted lines and the
detected phrases go to the Claude API. With Azure speech-to-text, call audio also goes to Microsoft.

All 17 records are in the [documentation index](README.md#architecture-decisions).

## Tech stack

| Layer               | Technology                              | Notes                                                                 |
| ------------------- | --------------------------------------- | --------------------------------------------------------------------- |
| Audio streaming     | Apache Kafka with Zookeeper             | One topic per region and desk                                         |
| Pipeline            | Apache Airflow 2.9                      | One run per finished call                                             |
| Speech-to-text      | Whisper (self-hosted) or Azure          | Set with `STT_PROVIDER`                                               |
| Speaker separation  | pyannote.audio                          | Labels each line `AGENT` or `CUSTOMER`                                |
| Redaction and rules | spaCy 3 and YAML rule files             | English and Spanish                                                   |
| Model score         | Claude API                              | Set with `LLM_MODEL`; default `claude-sonnet-4-6`                     |
| Storage             | PostgreSQL 16 with TimescaleDB          | Scores are in a hypertable                                            |
| Reporting           | dbt                                     | Restricted database role                                              |
| API                 | Node.js, Express, Socket.io, TypeScript | REST and WebSocket; Prometheus metrics                                |
| Dashboard           | React 18, Vite, TypeScript              |                                                                       |
| Sign-in             | Auth0                                   | Roles `supervisor`, `compliance`, `agent`                             |
| Monitoring          | Prometheus, Alertmanager, Grafana       | Configuration files; PagerDuty routing                                |
| Deployment          | Docker Compose; Kubernetes files        | Kubernetes is [not ready to use](DEPLOYMENT.md#before-you-can-deploy) |

## Repository structure

```text
api/                 Express + Socket.io: calls, reviews, feedback
dashboard/           React web app
services/
  ingestion/         Cuts audio into chunks and sends them to Kafka
  stt/               Speech to text (Whisper or Azure)
  diarization/       Separates agent and customer
  nlp-engine/        Redaction, rules (rules/), prompts (prompts/), model score
  risk-scorer/       Final score and publishing
  shared/            Database, logging, retention, review sampling
analytics/           dbt reporting models
infra/               Airflow, PostgreSQL scripts, Kafka, Kubernetes, monitoring, Vault
tests/               Unit, regression, integration, database, browser and load tests
docs/                Documentation
planning/            Brand guide, project rules, sprint plan
```

## Measured results

| Measure                                                | Result                         | Source                                  |
| ------------------------------------------------------ | ------------------------------ | --------------------------------------- |
| Compliant sentences wrongly flagged                    | 0 of 8 (8 of 8 before ADR-005) | Probe of the rules alone, December 2026 |
| Customer questions wrongly flagged                     | 0 of 2 (2 of 2 before ADR-005) | Same probe                              |
| **Reworded violations detected**                       | **0 of 10**                    | Same probe                              |
| Attempts to hide a violation behind a denial, detected | 18 of 18                       | Unit tests                              |
| Mis-selling scripts scoring 86 or more                 | 5 of 5                         | Regression tests                        |

Read these with their limits:

- The probe sentences were used to write the rules, so they show that known mistakes stay fixed. They are not an accuracy figure.
- The rules alone miss violations said in other words. The language model may catch some, but how many has not been measured.
- There is no miss rate on real calls. It needs the call reviews, which have not started.
- **There is no reliable speed figure.** The May 2026 [load test](performance/bottleneck-report.md) reports 4.2 s from score to dashboard, but the address it sent scores to did not work in the code of that date. It also skipped speech-to-text and the language model. It must be repeated.

## Targets

These are goals. None has been confirmed in production.

| Requirement  | Target                                   | State                                                                                  |
| ------------ | ---------------------------------------- | -------------------------------------------------------------------------------------- |
| Latency      | Score within 8 seconds of the phrase     | Not met: calls are scored after they end ([ADR-007](adr/ADR-007-live-scoring-path.md)) |
| Coverage     | Every call processed, none lost silently | Failures raise alerts; not tested with real call traffic                               |
| Availability | 99.9% in business hours                  | Not measured                                                                           |
| Retention    | Transcripts 7 years, audio 30 days       | Built; audio deletion depends on the storage service                                   |
| Privacy      | Personal data redacted before storage    | Built, with [known limits](privacy/gdpr-review.md#known-limits)                        |
