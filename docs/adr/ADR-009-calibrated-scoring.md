# ADR-009 — Calibrated Scores and Thresholds

**Status:** Proposed  
**Date:** 2026-12-28  
**Phase:** 3 · **Effort:** Medium · **Depends on:** ADR-006, ADR-008  
**Decision needed from:** Compliance (acceptable miss rate, always-Critical list), a statistician's review  
**Research:** [4.5](../RESEARCH.md#45-calibrated-thresholds)

## Context

The score adds fixed points per finding (30, 20, 20 or 12) and then takes the higher of that total and the LLM's number. The points were chosen by judgement. Nobody can say what share of violations a threshold of 86 catches, and context can never lower a false alarm.

Since this was written, a call that breaks a Critical rule scores at least 61, whatever else was said. That value was also chosen by judgement and awaits Compliance. The always-Critical list below would replace it.

## Decision

1. **Combine evidence with logistic regression** over rule findings, classifier probabilities and LLM decisions. Each input's contribution can be shown to the reviewer.
2. **Keep an always-Critical list.** Phrases chosen by Compliance raise a Critical alert whatever the model says.
3. **Set thresholds with conformal risk control**, so the expected miss rate stays below a limit that Compliance chooses.
4. **Keep the 0–100 scale and the 31, 61 and 86 cut-offs.** Map the new thresholds onto them, so the API, dashboard and reports do not change.
5. **Version it.** Weights and thresholds live in `services/risk-scorer/calibration/v{N}.json` with their data period, sample size and promised miss rate.
6. **Fall back safely.** If an input is missing, use today's scoring and mark the score.

### How much data it needs

| Promised miss rate | Fewest labelled violations, best case |
| ------------------ | ------------------------------------- |
| 10%                | 9                                     |
| 5%                 | 19                                    |

These are mathematical minimums, where the detector misses none of them. **Plan for several hundred.** Violations found through the high-risk queue are easier than average, so the calculation must use ADR-006's sampling probabilities. That weighting is the part most in need of a statistician's review.

## Build steps

1. Evaluation report on today's scoring, as the baseline.
2. Training and calibration job, reading reviewed calls in place.
3. New aggregator behind a version setting, in shadow mode.
4. "Why this score" breakdown in call detail.
5. Monthly check, with an alert when the promised limit is exceeded.

## Test plan

| Test                                                                   | Pass condition                                                            |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Simulation** with a known violation rate and the three review queues | Average miss rate is within the promised limit                            |
| Simulation **without** the sampling weights                            | Limit is broken, which proves the test can detect the error               |
| Reviewed calls from a later month                                      | Miss rate within the limit overall; results shown by language and product |
| Known mis-selling scripts                                              | Still score 86 or more                                                    |
| Each always-Critical phrase with every other input at its lowest       | Critical                                                                  |
| Adding a violation to a call                                           | Never lowers the score                                                    |
| Same input and version                                                 | Same score                                                                |

**Done when** the promised limit holds on a month of calls that played no part in the calibration.

## Consequences

- "Critical" gets a measured meaning that can be shown to a regulator.
- The guarantee is an average, and holds only while new calls resemble the labelled ones. Recalibrate after changes to products, scripts, rules or models.
- Scores before and after the change are not directly comparable. Reports must show the version.

**Rollback:** select the previous scoring version.

## Alternatives considered

- **Tune the points by hand.** Rejected: it still gives no error rate.
- **A more complex model.** Rejected for now: a small gain at best with this little data, and harder to explain.
