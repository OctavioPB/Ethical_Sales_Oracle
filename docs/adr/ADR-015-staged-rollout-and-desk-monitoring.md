# ADR-015 — Staged Rollout and Desk Monitoring

**Status:** Proposed  
**Date:** 2026-12-28  
**Phase:** 3 · **Effort:** Small (rollout), small to medium (monitoring) · **Depends on:** ADR-006, ADR-007  
**Decision needed from:** pilot customer, Compliance, legal counsel, a statistician's review  
**Research:** [4.11](../RESEARCH.md#411-agent-and-desk-trend-monitoring), [4.12](../RESEARCH.md#412-proving-impact-by-staged-rollout)

## Context

The business case says ESO reduces violations, but no measurement supports it. A simple before-and-after comparison would also pick up new products, new scripts and seasonal changes.

## Decision

### Part A: prove the effect

1. **Run silently on every desk** first. ESO scores calls and nobody sees alerts. This gives a baseline and the false-alarm rate.
2. **Switch desks on in random order**, a few at a time. Desks still waiting are the comparison.
3. **Measure violations found by random reviews (ADR-006), never ESO's own alerts.** Alerts would change with the detector, not only with behaviour.
4. **Write the analysis plan before the first desk is switched on:** main measure, calendar adjustment and sample size. Freeze detector versions during the trial.

If desks can be split in half, use a plain parallel trial instead. It is simpler and less exposed to changes over time.

**During the silent run, ESO may record serious violations that nobody is alerted to.** Compliance must decide beforehand how those are handled. Our recommendation is a daily check of Critical calls by Compliance, outside the sales line.

### Part B: watch desks over time

- A dbt model, `fct_desk_violation_trend`, runs a CUSUM chart per desk. It raises a signal when confirmed violations stay above the expected level.
- The expected level accounts for product and language mix.
- Built on **reviewed** violations from the random queue, not on scores.
- **Desk level only.** The analytics role has no access to `agent_id`, and that stays so. Agent-level monitoring would need its own ADR, legal classification and staff consultation.
- A signal starts a conversation. It is not a ranking or a disciplinary measure.

## Build steps

1. Simulate the trial, using the number of desks, call volume and baseline rate, to learn the smallest effect it could detect.
2. Alert visibility per desk, controlled by configuration.
3. Silent run, then the baseline report.
4. Randomised switch-on and analysis.
5. Desk trend model, tuned on the baseline.

## Test plan

| Test                                                                  | Pass condition                                                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Simulated trial with no real effect**                               | Reports an effect in about 5% of runs, no more                                  |
| Simulated trial with a rising trend over time and no real effect      | Still about 5%                                                                  |
| Simulated trial with the smallest effect that matters to the customer | Detected in at least 80% of runs. **If not, extend the trial or do not run it** |
| Desk that is switched off                                             | Scores stored; no alert reaches any screen                                      |
| CUSUM on simulated stable desks                                       | False signals no more often than agreed                                         |
| CUSUM on a simulated doubling of violations                           | Signal within the agreed number of reviewed calls                               |
| Change in product mix without a change in conduct                     | No increase in signals                                                          |

**Done when** a pilot customer has a measured change with a confidence interval, whatever the result.

## Consequences

- A credible figure for sales and for the customer's own business case. It may also show no effect.
- Violations are rare, so a small pilot may not detect a real improvement. The simulation tells us before we commit.
- Switching desks on in stages delays the benefit for the last ones.

**Rollback:** alert visibility is a setting per desk.

## Alternatives considered

- **Before-and-after comparison.** Rejected: it cannot separate ESO's effect from other changes.
- **League tables of agents.** Rejected: unfair with few calls each, and likely to raise the legal risk category.
