# Documentation

Start with the [project README](../README.md). To change the code, read [CONTRIBUTING.md](../CONTRIBUTING.md).

| Folder         | Document                                                                                   | What it is                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `.`            | [USAGE.md](USAGE.md)                                                                       | User guide: regulatory context, roles, daily workflow, Airflow DAGs                                                        |
| `.`            | [SETUP.md](SETUP.md)                                                                       | Set-up, optional services, settings, common commands                                                                       |
| `.`            | [ARCHITECTURE.md](ARCHITECTURE.md)                                                         | Pipeline, rules, guarantees, measured results, targets                                                                     |
| `.`            | [DEVELOPMENT.md](DEVELOPMENT.md)                                                           | Running the tests                                                                                                          |
| `.`            | [DEPLOYMENT.md](DEPLOYMENT.md)                                                             | Kubernetes files, and what is missing to use them                                                                          |
| `security/`    | [CI_CHECKS.md](security/CI_CHECKS.md)                                                      | Security checks that run in CI                                                                                             |
| `runbook/`     | [incident-response.md](runbook/incident-response.md)                                       | What to do when the pipeline fails or data leaks                                                                           |
| `post-launch/` | [review-template.md](post-launch/review-template.md)                                       | Checklists for days 3, 7 and 30 after launch                                                                               |
| `.`            | [onboarding-supervisor.md](onboarding-supervisor.md)                                       | Guide for supervisors                                                                                                      |
| `.`            | [onboarding-compliance.md](onboarding-compliance.md)                                       | Guide for compliance officers                                                                                              |
| `.`            | [RESEARCH.md](RESEARCH.md)                                                                 | Techniques that could strengthen ESO, with sources                                                                         |
| `research/`    | [Thesis.pdf](research/thesis/Thesis.pdf), [Thesis-esp.pdf](research/thesis/Thesis-esp.pdf) | Academic review of the project, in English and Spanish. The HTML sources are beside them; print them to PDF from a browser |
| `security/`    | [rbac-matrix.md](security/rbac-matrix.md)                                                  | What each role can do, by endpoint                                                                                         |
| `security/`    | [owasp-review.md](security/owasp-review.md)                                                | Review against the OWASP Top 10                                                                                            |
| `privacy/`     | [gdpr-review.md](privacy/gdpr-review.md)                                                   | Legal basis, data inventory, redaction, retention                                                                          |
| `performance/` | [bottleneck-report.md](performance/bottleneck-report.md)                                   | Load test findings and fixes                                                                                               |
| `img/`         | Screenshots                                                                                | Taken from the running app with invented sample calls                                                                      |

Outside this folder: the [brand guide](../planning/BRAND.md), the [project rules](../planning/CLAUDE.md) and the
[sprint plan](../planning/PLAN.md).

## Architecture decisions

"Proposed" means the decision still needs approval, even where the code exists.

| ADR                                                      | Decision                                    | Status                    | Built |
| -------------------------------------------------------- | ------------------------------------------- | ------------------------- | ----- |
| [001](adr/ADR-001-stt-provider.md)                       | Speech-to-text provider                     | Accepted                  | Yes   |
| [002](adr/ADR-002-llm-prompt-versioning.md)              | Versioned prompts                           | Accepted                  | Yes   |
| [003](adr/ADR-003-dbt-reporting-layer.md)                | dbt for reports                             | Accepted                  | Yes   |
| [004](adr/ADR-004-detection-roadmap.md)                  | Roadmap and release gates                   | Proposed                  | n/a   |
| [005](adr/ADR-005-context-aware-rules.md)                | Rules that look at speaker and denial       | Proposed                  | Yes   |
| [006](adr/ADR-006-call-reviews-and-miss-rate.md)         | Call reviews and a measured miss rate       | Proposed                  | Yes   |
| [007](adr/ADR-007-live-scoring-path.md)                  | Live scoring                                | Proposed                  | No    |
| [008](adr/ADR-008-staged-detection.md)                   | Detection of reworded violations            | Proposed                  | No    |
| [009](adr/ADR-009-calibrated-scoring.md)                 | Calibrated scores and thresholds            | Proposed                  | No    |
| [010](adr/ADR-010-ordered-disclosures.md)                | Disclosures checked in order                | Proposed                  | No    |
| [011](adr/ADR-011-product-claim-checking.md)             | Product claims checked against documents    | Proposed                  | No    |
| [012](adr/ADR-012-live-agent-prompts.md)                 | Live prompts for agents                     | Proposed                  | No    |
| [013](adr/ADR-013-customer-support-signals.md)           | Signals that a customer needs support       | Blocked by privacy review | No    |
| [014](adr/ADR-014-tamper-evident-audit-trail.md)         | Tamper-evident audit trail                  | Proposed                  | No    |
| [015](adr/ADR-015-staged-rollout-and-desk-monitoring.md) | Staged rollout and desk monitoring          | Proposed                  | No    |
| [016](adr/ADR-016-market-rule-packs.md)                  | Rule packs by market                        | Proposed                  | No    |
| [017](adr/ADR-017-violation-cases.md)                    | Violation cases, from finding to resolution | Proposed                  | No    |
