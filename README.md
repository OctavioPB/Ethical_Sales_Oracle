# Ethical Sales Oracle

> **Check every sales call for misleading promises, not just the few that someone has time to hear.**

[![CI](https://github.com/OctavioPB/Ethical_Sales_Oracle/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/OctavioPB/Ethical_Sales_Oracle/actions/workflows/ci.yml)
![Status: Prototype](https://img.shields.io/badge/status-Prototype-C8982A?style=flat-square)
![Node.js 22](https://img.shields.io/badge/Node.js%2022-003366?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-003366?style=flat-square)
![React 18](https://img.shields.io/badge/React%2018-003366?style=flat-square)
![Python](https://img.shields.io/badge/Python-003366?style=flat-square)
![Kafka](https://img.shields.io/badge/Kafka-003366?style=flat-square)
![dbt](https://img.shields.io/badge/dbt-003366?style=flat-square)
![Claude](https://img.shields.io/badge/Claude-003366?style=flat-square)
![License: Proprietary](https://img.shields.io/badge/license-Proprietary-555555?style=flat-square)

Ethical Sales Oracle transcribes recorded sales calls in regulated industries, and shows supervisors when an agent made a prohibited promise or skipped a required warning. Today it works after the call ends; live scoring is [planned](docs/adr/ADR-007-live-scoring-path.md).

![Dashboard with nine sample calls coloured by risk](docs/img/dashboard.png)

_Every screen on this page shows invented calls, with scores written by hand for the demo._

## The problem

Banks, insurers and pharmaceutical companies must control what their agents say. Human reviewers can only listen to a small sample of calls, so most problems are found after the contract is signed, when they already mean complaints, refunds or fines.

## What it does

| Feature                  | What it gives you                                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| **Risk score**           | 0–100 per call. A call that breaks a Critical rule scores at least 61 (High)                        |
| **Three kinds of risk**  | Prohibited promises, missing disclaimers and pressure tactics, with 12 rules in English and Spanish |
| **Explained alerts**     | The exact phrase that was flagged, and the reason for the score                                     |
| **Supervisor log**       | Agent alerts, pause requests and notes. They are only recorded: ESO does not contact the agent      |
| **False-positive flags** | A supervisor names the rule that was wrong, so each rule can be measured                            |
| **Blind call reviews**   | Compliance judges calls picked mostly at random, to estimate what ESO misses                        |
| **Call report**          | Transcript, flagged phrases, explanation and actions, exported as JSON                              |
| **Privacy controls**     | Personal data redacted before storage, and retention rules                                          |

The rules were written with Spanish, UK, US and EU obligations in mind. See the [user guide](docs/USAGE.md#why-it-exists).

## See it in action

|                                                                                                               |                                                                                                                |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| ![Call transcript with flagged phrases](docs/img/call-detail.png)<br>**Call detail**: phrases and explanation | ![Review page with a verdict form](docs/img/review.png)<br>**Call review**: a verdict without seeing the score |

## How it works

```mermaid
flowchart LR
    A[Finished<br/>sales call] --> B[Transcript with<br/>agent and customer]
    B --> P[Personal data<br/>removed]
    P --> C[Written rules find<br/>risky phrases]
    C --> D[Claude reads<br/>the context]
    D --> E[Risk score:<br/>the higher of the two]
    E --> F[Supervisor<br/>reviews and acts]
    E --> G[Compliance<br/>review and report]
```

If Claude is not available, the call is still scored by the rules. Claude can raise a score, never lower it.

## Quick start

You need Docker. No account or key is required for the demo. Running ESO needs the author's written approval ([LICENSE](LICENSE)).

```bash
git clone https://github.com/OctavioPB/Ethical_Sales_Oracle.git
cd Ethical_Sales_Oracle
docker compose up -d
```

Open `http://localhost:5173` and click **Try demo** to see nine synthetic banking calls. The first start takes a few minutes. For Airflow, monitoring and settings, see [Setup](docs/SETUP.md).

## Built with

Node.js · TypeScript · React · Python · Apache Kafka · Apache Airflow · Whisper · spaCy · Claude · PostgreSQL with TimescaleDB · dbt

## Status and limits

- Prototype, shown with synthetic calls. It has not been used on real calls.
- **Not live and not connected to a phone system.** Calls are scored after they end, and nothing starts the pipeline by itself yet.
- **The rules miss violations said in other words:** 0 of 10 were detected in a small test. Claude may catch some; how many has not been measured. See the [results](docs/ARCHITECTURE.md#measured-results).
- Compliance has not yet approved the wording of the rules or the minimum score of 61.
- Every supervisor can see every call, and redaction can miss unusual names and addresses.
- The **Reports** page is empty, and the preferences on the **Settings** page have no effect yet.
- The Kubernetes files are [not ready to deploy](docs/DEPLOYMENT.md#before-you-can-deploy).
- It supports a compliance team and does not replace one. It is not legal advice, and no regulator has certified it.
- Recording and analyzing calls requires a legal basis and notice to participants in most countries.

## Documentation

| Document                             | What you will find                                                                                                                                                                 |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [User guide](docs/USAGE.md)          | Regulatory context, roles and daily workflow                                                                                                                                       |
| Onboarding                           | [Supervisors](docs/onboarding-supervisor.md) · [Compliance officers](docs/onboarding-compliance.md)                                                                                |
| [Setup](docs/SETUP.md)               | Demo, local development and configuration                                                                                                                                          |
| [Architecture](docs/ARCHITECTURE.md) | Pipeline, rules, measured results, structure and targets                                                                                                                           |
| [Development](docs/DEVELOPMENT.md)   | Running the tests · [Contributing](CONTRIBUTING.md)                                                                                                                                |
| [Deployment](docs/DEPLOYMENT.md)     | Kubernetes files, and what is missing to use them                                                                                                                                  |
| Operations                           | [Incident response](docs/runbook/incident-response.md) · [Post-launch review](docs/post-launch/review-template.md) · [Load test](docs/performance/bottleneck-report.md)            |
| Security and privacy                 | [OWASP review](docs/security/owasp-review.md) · [Role matrix](docs/security/rbac-matrix.md) · [CI checks](docs/security/CI_CHECKS.md) · [GDPR review](docs/privacy/gdpr-review.md) |
| Decisions                            | [Roadmap](docs/adr/ADR-004-detection-roadmap.md) · [All 17 decision records](docs/README.md#architecture-decisions)                                                                |
| Research                             | [Techniques and sources](docs/RESEARCH.md) · Academic review in [English](docs/research/thesis/Thesis.pdf) and [Spanish](docs/research/thesis/Thesis-esp.pdf)                      |
| Project planning                     | [Brand guide](planning/BRAND.md) · [Project rules](planning/CLAUDE.md) · [Sprint plan](planning/PLAN.md)                                                                           |

The full index is in [docs/README.md](docs/README.md).

## License

Proprietary. All rights reserved. See [LICENSE](LICENSE), or contact the repository owner about licensing.

---

<div align="center">

**OPB** · _From Pipeline to Decision_

[Octavio Pérez Bravo](https://github.com/OctavioPB) · Data & AI Strategy Architect

</div>
