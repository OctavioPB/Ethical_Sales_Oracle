# ADR-006 — Call Reviews and a Measured Miss Rate

**Status:** Proposed  
**Date:** 2026-12-28  
**Phase:** 1 · **Effort:** Small to medium · **Depends on:** ADR-004 prerequisites 4 and 5  
**Built:** steps 1–4 in code; the trial (step 5) has not started  
**Decision needed from:** Compliance (reviewers, sample size), DPO  
**Research:** [4.4](../RESEARCH.md#44-a-measured-miss-rate), [4.13](../RESEARCH.md#413-smarter-reviewer-queues)

## Context

Supervisors can report false alarms, but nothing measures the violations ESO misses. ADR-008, 009, 011, 013 and 015 all need calls that people have labelled, including clean ones. **This is the most valuable item to start.**

## Decision

### Review queues

A daily job, `eso_review_sampling_v1`, picks calls for three queues:

| Queue            | Selection                                | Purpose                                  |
| ---------------- | ---------------------------------------- | ---------------------------------------- |
| **Random**       | Random calls from those ESO did not flag | Estimate missed violations               |
| **Highest risk** | Top scores                               | Confirm violations and find false alarms |
| **Uncertain**    | Scores close to an alert threshold       | Improve the detectors                    |

"Not flagged" means a score of 30 or less. Each selection stores its **sampling probability**. Without it, the queues cannot be combined into a fair estimate.

### Reviewing

- Random-queue reviewers do not see the score or alerts until they submit, so ESO's opinion does not influence theirs.
- Verdicts are `VIOLATION`, `CLEAN` or `UNSURE`. A violation names the rule, or "no rule covers this", and the transcript line.
- A second person reviews 10% of calls independently. We report agreement as Cohen's kappa.
- Reviews are append-only. A correction is a new row.

### Data and access

- `review_assignments`: call, queue, sampling probability, detector version, round.
- `call_reviews`: assignment, verdict, reviewer, time.
- `review_findings`: review, rule or "uncovered", transcript line, note.
- Endpoints: `GET /api/reviews/next` and `POST /api/reviews/:assignmentId`, for the `compliance` role only. **This changes the role model**, because compliance officers are read-only today. Update the RBAC matrix and its tests.
- dbt gets column-level access to verdicts, never to reviewers or notes, following [ADR-003](ADR-003-dbt-reporting-layer.md).

### What we publish

A new dbt model, `fct_detection_quality`, reports two different numbers. They must not be confused:

1. **Violations among unflagged calls.** With 300 random calls and none found, the 95% upper bound is about 1%. With 600 it is about 0.5%.
2. **Share of all violations missed.** This is what buyers will ask about, and it can be much larger.

> Example: of 10,000 calls, ESO flags 500 and reviewers confirm 400. If up to 1% of the other 9,500 contain a violation, up to 95 were missed. ESO may then have missed as many as 95 of 495 violations, or 19%, even though "fewer than 1% of unflagged calls contain one".

`UNSURE` counts as a violation in the upper bound. Use exact binomial intervals at first. If people check the figure before the sample is complete, switch to confidence sequences, which stay valid however often they are viewed.

### Choices made while building

- **Every review is blind, not only the random queue.** The API does not reveal the queue either, because it would show whether ESO flagged the call. The score is not shown after submission, so corrections stay blind.
- **The random queue takes a fixed share of calls (5%), not a fixed number per day.** A fixed number would over-represent quiet days. For 300 reviews a month, this needs about 6,000 unflagged calls; change `random_rate` in `services/shared/review_sampling.py` to suit, from the first day of a month.
- **Calls are sampled 4 days later**, when their scores can no longer change.
- **Estimates stay empty until the month's random sample is fully reviewed.** Nobody can watch the bound while it is still moving, so confidence sequences are not needed.
- **The share of all violations missed is a cautious upper bound.** It counts only flagged violations that reviewers confirmed. By default 5 high-risk calls are reviewed a day, so it stays high at firms with many violations until more are reviewed.

## Build steps

1. Migration, sampling job and access rules.
2. Review API and its RBAC tests.
3. Review page in the dashboard, following `BRAND.md`.
4. `fct_detection_quality` with dbt unit tests.
5. A two-week trial with real reviewers, then adjust the form.

## Test plan

| Test                                                               | Pass condition                                                             |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| **Simulation:** 1,000 generated months with a known violation rate | The 95% bound holds in at least 95% of them, allowing for simulation error |
| Sampling job run twice for the same day                            | No duplicate assignments                                                   |
| Every unflagged call in the period                                 | Has a non-zero, recorded chance of selection                               |
| API request for a random-queue call before submission              | Response contains no score, alert or rationale                             |
| Supervisor, agent and anonymous requests                           | Refused (403, 403, 401)                                                    |
| dbt fixture with hand-calculated answers                           | Exact match                                                                |
| Reviewer page                                                      | Fully usable by keyboard                                                   |

**Done when** 300 random calls have been reviewed, both numbers are published with their bounds, and agreement between reviewers has been reported. If kappa is below 0.6, clarify the review guide before using the labels for training.

## Consequences

- ESO can state its own error rate, which is the strongest claim identified in the research.
- The first result may be uncomfortable. Agree beforehand who sees it and how it is shared.
- Reviewers work from transcripts, and ESO keeps audio for only 24 hours in Kafka. **Speech-to-text errors will not show up** unless reviewers can open the firm's own recording. Record which source each review used.
- Finding a violation may oblige the firm to act. Compliance must define that process before the first review.

**Rollback:** pause the sampling job. Existing reviews remain.

## Alternatives considered

- **Use false-positive flags alone.** Rejected: they only cover calls ESO already flagged.
- **Let an LLM label the calls.** Rejected as ground truth: it could share the detector's blind spots. It may later reduce the human sample through prediction-powered inference.
- **Learned reviewer assignment.** Postponed until there are thousands of reviews.
