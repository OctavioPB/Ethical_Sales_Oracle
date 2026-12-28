# ADR-004 — Roadmap and Release Gates for the Research Features

**Status:** Proposed  
**Date:** 2026-12-28  
**Decision needed from:** Engineering Lead, Compliance, DPO, Product Owner

## Context

[RESEARCH.md](../RESEARCH.md) ranks 13 opportunities. They depend on each other, and most need calls that people have reviewed, which ESO does not collect today. Without a shared order and shared tests, we could ship features whose accuracy nobody can state.

This ADR sets the order, the common test method and the rule for going live. ADR-005 to ADR-017 each cover one feature. ADR-016 and ADR-017 are not in the research; they fill gaps found in the code.

## Decision

### 1. Build in five phases

Each phase ends with a gate. A phase may start early, but nothing it produces reaches users until the previous gate passes.

| Phase                 | Work                                                                                                                                                                                                                                               | Gate                                                                         |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **0. Foundations**    | Prerequisites below                                                                                                                                                                                                                                | All prerequisites closed                                                     |
| **1. Trustworthy**    | [ADR-005](ADR-005-context-aware-rules.md) rules, [ADR-006](ADR-006-call-reviews-and-miss-rate.md) reviews                                                                                                                                          | First miss-rate estimate published with its confidence bound                 |
| **2. Live**           | [ADR-007](ADR-007-live-scoring-path.md) live path, [ADR-008](ADR-008-staged-detection.md) staged detection, [ADR-016](ADR-016-market-rule-packs.md) rule packs by market                                                                           | 95th percentile from phrase to alert is 8 seconds or less on real-time audio |
| **3. Provable**       | [ADR-009](ADR-009-calibrated-scoring.md) calibration, [ADR-014](ADR-014-tamper-evident-audit-trail.md) audit trail, [ADR-015](ADR-015-staged-rollout-and-desk-monitoring.md) rollout, [ADR-017](ADR-017-violation-cases.md) violation cases        | The promised miss rate holds on a later month of calls                       |
| **4. Differentiated** | [ADR-010](ADR-010-ordered-disclosures.md) ordered disclosures, [ADR-011](ADR-011-product-claim-checking.md) claim checking, [ADR-012](ADR-012-live-agent-prompts.md) agent prompts, [ADR-013](ADR-013-customer-support-signals.md) support signals | Each feature beats the previous version on reviewed calls                    |

```mermaid
flowchart LR
  P0[Phase 0<br/>Foundations] --> A5[005 Rules]
  P0 --> A6[006 Reviews]
  P0 --> A14[014 Audit trail]
  P0 --> A7[007 Live path]
  A5 --> A8[008 Staged detection]
  A6 --> A8
  A6 --> A9[009 Calibration]
  A8 --> A9
  A5 --> A10[010 Ordered disclosures]
  A8 --> A11[011 Claim checking]
  A7 --> A12[012 Agent prompts]
  A10 --> A12
  A8 --> A13[013 Support signals]
  A6 --> A15[015 Rollout]
  A7 --> A15
  A5 --> A16[016 Rule packs]
  A6 -.-> A16
  A6 --> A17[017 Violation cases]
  A14 -.-> A17
```

Dotted lines mark links that help but do not block. ADR-010 (post-call version) and ADR-014 need no labelled calls, so they can fill spare capacity at any point after phase 0.

### 2. Close these prerequisites first

Found while planning, by reading the code. Items 1–6 are fixed in code on the `fix/phase-0-foundations` branch (6 for new calls only; calls already stored still need a one-off redaction). Items 7 and 8 are open:

| #   | Problem                                                                                                                                                                                                              | Fix                                                                                                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `.env.example` and the fallback in `eso_stt_v1.py` name `claude-sonnet-4-20250514`, retired on 15 June 2026. The Kubernetes config uses `claude-sonnet-4-6`, which is still served                                   | Choose one current model, test it with the regression suite, and set it in all three places                                                                                                                |
| 2   | If the LLM call fails, `score_call` fails and the call gets **no score**, even when the rules found violations                                                                                                       | Publish the rule-only score, marked "LLM unavailable", and queue a re-score                                                                                                                                |
| 3   | After 7 years the retention DAG clears `utterances` only. Transcript text stays in `risk_events` (`utterance`, `matched_phrase`), and `rationale_text` is kept although the GDPR review says it is cleared           | Extend the DAG to those columns and test it. Have the DPO decide on supervisors' free text. The job also never matched a call, because nothing set `calls.ended_at`: set it, and fall back to `started_at` |
| 4   | Tables are created by scripts that run only on an empty database, so new columns never reach an existing one                                                                                                         | Add versioned SQL migrations, run by CI on both an empty database and a copy of the previous schema                                                                                                        |
| 5   | Scores do not record which rules produced them                                                                                                                                                                       | Store a `detector_version` (hash of rules, models and thresholds) with every score                                                                                                                         |
| 6   | Emails, national IDs and birth dates are not redacted (GDPR review gaps 002–004)                                                                                                                                     | Close all three before any customer speech is sent to the LLM (ADR-008) or used for new purposes (ADR-013)                                                                                                 |
| 7   | Legal classification under the EU AI Act is undecided                                                                                                                                                                | Counsel confirms the classification and whether staff representatives must be consulted                                                                                                                    |
| 8   | Name redaction uses an English model on Spanish calls. It replaces some prohibited phrases ("sin riesgo") with `[NAME]` before the rules run, hiding 4 of the 24 Spanish test phrases, and misses some Spanish names | Detect the language of each call and use a Spanish model for Spanish; run CI with the production models                                                                                                    |

### 3. Test every detector the same way

| Data set           | Contents                                                                                        | Used for                        | Where it lives                        |
| ------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------- |
| **Regression**     | Known mis-selling scripts and compliant sentences                                               | Blocking merges                 | `tests/regression/`                   |
| **Challenge set**  | New synthetic sentences, English and Spanish, written by someone who did not build the detector | Comparing versions              | `tests/evaluation/`                   |
| **Test audio**     | Scripts acted by consenting volunteers over a telephone line                                    | Speech accuracy and latency     | Test storage, outside the public repo |
| **Reviewed calls** | Real calls labelled under ADR-006                                                               | Any accuracy claim, calibration | Production database only              |

Rules for using them:

- Report precision, recall and false alarms per 100 calls, each with a confidence interval, and split by language.
- Split reviewed calls **by date**: train on earlier months, test on later ones.
- Never test on sentences used to write rules or train a model. The probe sentences in RESEARCH.md have now been used, so they are regression tests only.
- Never copy reviewed calls to the repo, CI or a developer machine. An Airflow job, `eso_evaluation_v1`, evaluates them in place and outputs totals only.

### 4. Release in three steps

1. **Shadow.** The new detector writes to a separate `shadow_events` table. Nobody is alerted.
2. **Pilot.** One desk sees the results.
3. **Live.** Enabled by configuration, as prompt versions already are under [ADR-002](ADR-002-llm-prompt-versioning.md).

Moving up a step requires:

- the regression suite passing;
- recall no worse, and false alarms no higher, than the version in use, unless Compliance accepts the trade in writing;
- Compliance sign-off recorded in the pull request.

Rollback means setting the previous version in configuration. Old rules, prompts, models and thresholds stay available.

## Consequences

- Every accuracy claim can be traced to a data set, a version and a date.
- Shadow runs cost extra compute and LLM calls.
- Reviewer time becomes the main constraint. If no reviewers are available, phases 2 to 4 can be built but not proven.

## Alternatives considered

- **Start with the visible features (phase 4).** Rejected: agent prompts and claim checks built on unmeasured detection would spread its errors to more people.
- **Build the live path before reviews.** Rejected as the order, though the work can overlap. Reviews are cheaper and every later ADR needs them.

## Not planned

Emotion or stress scoring, automatic call blocking, fine-tuning a large model, and replacing rules with an LLM. [RESEARCH.md, section 7](../RESEARCH.md#7-suggested-sequence) gives the reasons.
