# Ethical Sales Oracle

[![CI](https://github.com/OctavioPB/Ethical_Sales_Oracle/actions/workflows/ci.yml/badge.svg)](https://github.com/OctavioPB/Ethical_Sales_Oracle/actions/workflows/ci.yml)
[![Security audit](https://github.com/OctavioPB/Ethical_Sales_Oracle/actions/workflows/security.yml/badge.svg)](https://github.com/OctavioPB/Ethical_Sales_Oracle/actions/workflows/security.yml)
[![License: proprietary](https://img.shields.io/badge/license-proprietary-lightgrey)](LICENSE)
[![Academic review](https://img.shields.io/badge/review-1st%20edition%20PDF-C8982A)](docs/research/thesis/Thesis.pdf)
[![Architecture decisions](https://img.shields.io/badge/ADRs-17-003366)](docs/README.md#architecture-decisions)

[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](package.json)
[![React 18](https://img.shields.io/badge/React-18-20232A?logo=react&logoColor=61DAFB)](dashboard/package.json)
[![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)](api/src/app.ts)
[![Python 3.11](https://img.shields.io/badge/python-3.11-3776AB?logo=python&logoColor=white)](requirements-dev.txt)
[![Airflow 2.9](https://img.shields.io/badge/Airflow-2.9-017CEE?logo=apacheairflow&logoColor=white)](infra/airflow/dags)
[![Kafka](https://img.shields.io/badge/Kafka-231F20?logo=apachekafka&logoColor=white)](infra/kafka/topics.yaml)
[![PostgreSQL 16 + TimescaleDB](https://img.shields.io/badge/PostgreSQL%2016-TimescaleDB-4169E1?logo=postgresql&logoColor=white)](infra/docker/postgres/init)
[![dbt](https://img.shields.io/badge/dbt-reporting-FF694B?logo=dbt&logoColor=white)](analytics/dbt_project.yml)
[![Rules: English, Spanish](https://img.shields.io/badge/rules-English%20%C2%B7%20Spanish-27B97C)](services/nlp-engine/rules)

A compliance monitor for sales calls in banking, insurance and pharma. It transcribes each call, removes
personal data, checks what the agent said against written rules, and gives the call a risk score from 0 to 100
with the exact phrases behind it. Supervisors and compliance officers see the result in a web dashboard.

Compliance teams usually review a small sample of calls by hand. ESO is built to score every call, and to
measure honestly what it misses. **It is not in production yet:** today a call is scored after it ends, and
the connection to a phone system is still to be built. See [Known limits](#known-limits).

![Supervisor dashboard with nine sample calls coloured by risk score](docs/img/dashboard.png)

**Academic review:** [Thesis.pdf](docs/research/thesis/Thesis.pdf) (English) · [Thesis-esp.pdf](docs/research/thesis/Thesis-esp.pdf) (español).

_Every screenshot in this README comes from the running app with invented sample calls. Their scores and
explanations were written by hand to show the screens; they are not detector output._

## Contents

[The contract](#the-contract) · [A tour of the app](#a-tour-of-the-app) · [What it detects](#what-it-detects) ·
[Architecture](#architecture) · [Measured results](#measured-results) · [Run it](#run-it) · [Tests](#tests) ·
[Documentation](#documentation) · [Repository map](#repository-map) · [Known limits](#known-limits)

## The contract

| Rule                                               | How it is enforced                                                                                                                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The language model can raise a score, not lower it | The final score is the higher of the rule score and the model score                                                                                                               |
| A call is still scored if the model is down        | The rule score is published and marked as such; a job adds the model score later                                                                                                  |
| Transcripts are redacted before storage            | Names, phones, emails, accounts, national IDs and birth dates are replaced before any database write. [Some data can still get through](docs/privacy/gdpr-review.md#known-limits) |
| Every model call can be audited                    | Prompt and response hashes are stored, with the prompt version ([ADR-002](docs/adr/ADR-002-llm-prompt-versioning.md))                                                             |
| Rules are readable by compliance staff             | Phrases live in [YAML files](services/nlp-engine/rules), not in code                                                                                                              |
| Known mis-selling scripts must score critical      | Five scripts must score 86 or more, or CI fails                                                                                                                                   |
| Reviewers judge without seeing ESO's opinion       | The review API leaves out the score, the alerts and the reason a call was picked                                                                                                  |
| Each role sees only what it needs                  | Every data endpoint checks the role; [a test covers each boundary](docs/security/rbac-matrix.md)                                                                                  |

## A tour of the app

### Dashboard

One tile per call, coloured by risk, with a feed of high and critical alerts next to it. Updates arrive over
a WebSocket, with a check every 30 seconds if the connection drops. The heatmap works with the keyboard.

| Score  | Level    | Expected action                   |
| ------ | -------- | --------------------------------- |
| 0–30   | Low      | None                              |
| 31–60  | Medium   | Review the call                   |
| 61–85  | High     | Supervisor is alerted             |
| 86–100 | Critical | Supervisor acts on the call first |

### Call detail

The transcript with the flagged phrases marked, the model's explanation, and the log of supervisor actions.

![Call transcript with flagged phrases beside the risk explanation](docs/img/call-detail.png)

### False-positive flags

A supervisor who disagrees names the rule that was wrong. That is what makes it possible to measure each rule.

<img src="docs/img/false-positive.png" alt="Form listing the rules that fired, with a checkbox for each" width="340">

### Call reviews

Compliance officers judge calls that ESO picks, most of them at random. Their verdicts are the only way to
know what ESO misses ([ADR-006](docs/adr/ADR-006-call-reviews-and-miss-rate.md)).

![Review page with a transcript and a verdict form](docs/img/review.png)

## What it detects

Twelve rules, in English and Spanish. The wording still needs Compliance approval.

| Category            | Rules          | Severity                   | Points per finding | Example                              |
| ------------------- | -------------- | -------------------------- | ------------------ | ------------------------------------ |
| Prohibited promises | `PP-001`–`004` | Critical; `PP-004` is High | 30                 | "guaranteed return", "zero risk"     |
| Pressure tactics    | `PT-001`–`004` | High                       | 20                 | False urgency or scarcity            |
| Missing disclaimers | `MD-001`–`004` | High                       | 12                 | A required risk warning was not said |

Points add up to a maximum of 100. A call that breaks a Critical rule scores at least 61 (High), even if the agent
also gave every required warning. The rules ignore customers' questions and sentences that deny the claim
("this is not a guaranteed return"). A fourth category, off-script product claims, is
[planned](docs/adr/ADR-011-product-claim-checking.md): no rule detects it today.

The rules were written with these obligations in mind. ESO supports compliance work; it does not replace legal advice.

| Regulator    | Instrument                                  | Topic                                |
| ------------ | ------------------------------------------- | ------------------------------------ |
| CNMV (Spain) | Ley 6/2023, Articles 177 and 204 (MiFID II) | Call recording and suitability       |
| FCA (UK)     | SYSC 10A                                    | Recording of telephone conversations |
| FTC (USA)    | FTC Act, Section 5                          | Unfair or deceptive acts             |
| EMA (EU)     | Guidelines on promotional communications    | Promotion of medicines               |

## Architecture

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

| Decision                                | Reason                                                    | Record                                                    |
| --------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| Self-hosted Whisper by default          | Call audio stays in-house. Azure is an option             | [ADR-001](docs/adr/ADR-001-stt-provider.md)               |
| Versioned prompts                       | A past score can be traced to the prompt that produced it | [ADR-002](docs/adr/ADR-002-llm-prompt-versioning.md)      |
| dbt for reports, with a restricted role | Reports are tested, and cannot read transcripts           | [ADR-003](docs/adr/ADR-003-dbt-reporting-layer.md)        |
| Rules look at who speaks and at denials | Matching phrases alone flagged compliant sentences        | [ADR-005](docs/adr/ADR-005-context-aware-rules.md)        |
| Random call reviews                     | Flags show only wrong alerts, never missed violations     | [ADR-006](docs/adr/ADR-006-call-reviews-and-miss-rate.md) |

**Where data goes:** with Whisper, audio and full transcripts stay in-house. The agent's redacted lines and the
detected phrases go to the Claude API. With Azure speech-to-text, call audio also goes to Microsoft.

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
- **There is no reliable speed figure.** The May 2026 [load test](docs/performance/bottleneck-report.md) reports 4.2 s from score to dashboard, but the address it sent scores to did not work in the code of that date. It also skipped speech-to-text and the language model. It must be repeated.

## Run it

Running ESO needs the author's written approval ([LICENSE](LICENSE)).

You need Docker Desktop. No accounts or keys are required for the demo.

```bash
git clone https://github.com/OctavioPB/Ethical_Sales_Oracle.git
cd Ethical_Sales_Oracle
docker compose up -d
```

Open **http://localhost:5173** and select **Try demo**. You get nine sample calls and the supervisor role.
The first start takes a few minutes while Docker downloads the images.

Set-up for development, Airflow, monitoring, reports and settings are in
[LOCAL_DEVELOPMENT.md](docs/operations/LOCAL_DEVELOPMENT.md).

## Tests

```bash
pnpm lint && pnpm format:check
pnpm test                          # API, dashboard and ingestion
pytest tests/unit/ tests/regression/ tests/integration/
```

[CI](.github/workflows/ci.yml) runs these on every pull request, and also tests the SQL against a real database,
builds the dbt models and the Airflow image, and validates the Kubernetes files. The
[security workflow](.github/workflows/security.yml) scans for secrets, vulnerable dependencies and unsafe code.
Browser tests are skipped until a staging environment is configured.

## Documentation

The full index is in [docs/README.md](docs/README.md). To change the code, start with [CONTRIBUTING.md](CONTRIBUTING.md).

| Document                                                  | What it is                                                                                              |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [Local development](docs/operations/LOCAL_DEVELOPMENT.md) | Set-up, optional services, settings, common commands                                                    |
| [Deployment](docs/operations/DEPLOYMENT.md)               | Kubernetes files, and what is missing to use them                                                       |
| [Supervisor guide](docs/onboarding-supervisor.md)         | How to use the dashboard                                                                                |
| [Compliance guide](docs/onboarding-compliance.md)         | Reviewing calls, reports, retention                                                                     |
| [Roadmap](docs/adr/ADR-004-detection-roadmap.md)          | Order and release gates of the planned features                                                         |
| [Academic review](docs/research/thesis/Thesis.pdf)        | Design, evidence, limits and value, in 20 pages. Also [in Spanish](docs/research/thesis/Thesis-esp.pdf) |
| [Research](docs/RESEARCH.md)                              | The techniques behind the roadmap, with sources                                                         |
| [GDPR review](docs/privacy/gdpr-review.md)                | Data inventory, redaction, retention, open points                                                       |

## Repository map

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

## Known limits

- **Not live.** A call is scored after it ends. The target of 8 seconds after a phrase is spoken is a goal, not a result. [ADR-007](docs/adr/ADR-007-live-scoring-path.md) plans the live path.
- **No phone system connection.** The ingestion service does not receive audio yet, and nothing in this repository starts the pipeline when a call ends.
- **Supervisor actions are only recorded.** **Alert agent** and **Pause call** appear in the log and on other dashboards. Nothing reaches the agent.
- **Reports are unfinished.** The **Reports** page is empty, and the **Export report** button on a call opens a protected address without signing in, so it is refused. The API endpoint itself works.
- **The minimum score for Critical rules is provisional.** Compliance has not confirmed the value of 61.
- **No limit by desk.** Every supervisor can see every call.
- **Speakers can be swapped.** ESO assumes that the first person to speak is the agent.
- **Azure speech-to-text works in US English only.**
- **Redaction is not perfect.** Unusual names, spelled-out details and postal addresses can get through.
- **Not ready to deploy.** Most of the images that the Kubernetes files name cannot be built from this repository. See [Deployment](docs/operations/DEPLOYMENT.md#before-you-can-deploy).

## Author

Octavio Pérez Bravo ([@OctavioPB](https://github.com/OctavioPB))

## License

Proprietary, all rights reserved ([LICENSE](LICENSE)). Any use of the application and any copy of the
code, in whole or in part, needs the author's prior written approval. The software is provided as is,
without warranty, and its output is not legal or compliance advice.
