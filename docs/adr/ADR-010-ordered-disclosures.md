# ADR-010 — Ordered Disclosure Checks

**Status:** Proposed  
**Date:** 2026-12-28  
**Phase:** 4 (post-call version can start after phase 0) · **Effort:** Medium · **Depends on:** ADR-005; ADR-007 for live use  
**Decision needed from:** Compliance (which orderings are required)  
**Research:** [4.6](../RESEARCH.md#46-ordered-disclosure-checks)

## Context

ESO checks whether a warning appears anywhere in a call. A risk warning read out **after** the customer has agreed passes today, although it came too late to inform the decision.

## Decision

Add a third rule type, in YAML, with three fixed templates:

| Template   | Meaning                                     | Example                                                      |
| ---------- | ------------------------------------------- | ------------------------------------------------------------ |
| `precedes` | A must happen before B                      | Capital-at-risk warning before the customer commits          |
| `within`   | A must happen within N seconds after B      | Past-performance warning within 60 s of quoting past returns |
| `follows`  | After B, A must happen before the call ends | A false claim must be corrected                              |

```yaml
- rule_id: DO-001
  description: The capital-at-risk warning must come before the customer commits.
  severity: HIGH
  template: precedes
  first: RISK_WARNING_GIVEN
  then: CUSTOMER_COMMITTED
```

- **Labels come from detectors.** Existing rules supply the warnings and claims. New patterns supply commitment and correction, and ADR-008's classifier improves them later.
- **Plain code decides.** The order check is deterministic and gives the same answer every time.
- **Three states:** satisfied, violated or pending. "Pending" is what ADR-012 shows the agent.
- **Every alert states its reason**, such as "commitment at 04:12, risk warning at 06:30".
- **New category `DISCLOSURE_ORDER`.** Add it to the Python and TypeScript types, the aggregator and the dashboard labels. When the warning is missing altogether, raise only the existing missing-disclaimer finding, so one fault is not counted twice.

## Build steps

1. Compliance names the first three or four orderings and what counts as a commitment.
2. Rule type, loader validation and the evaluator.
3. Commitment and correction patterns, in English and Spanish.
4. Post-call use in shadow mode, with timestamps in call detail.
5. Live use on top of ADR-007.

## Test plan

| Test                                                                               | Pass condition                                                        |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Each template: right order, wrong order, missing, repeated and simultaneous events | Expected state                                                        |
| Thousands of random event sequences, compared with a simple brute-force checker    | Identical results                                                     |
| Events fed one at a time, as on a live call                                        | Same final answer as checking the whole call                          |
| Commitment detection on the challenge set, including "yes, I'm listening"          | Precision and recall reported; ordinary agreement is not a commitment |
| Warning after commitment, and warning missing                                      | One finding each                                                      |
| Reviewed calls                                                                     | Compliance confirms the reason given on a sample of 50 alerts         |

**Done when** Compliance accepts the reasons on those 50 alerts and the ADR-004 release rules are met.

## Consequences

- Catches late warnings, which ESO cannot see today, with reasons that are easy to check.
- Results are only as good as the labels. Deciding when a customer has "committed" is the hard part.
- `utterances` holds times per segment, so an order within one long segment is approximate. Treat such cases as "check manually".

**Rollback:** set `enabled: false` on the rule set.

## Alternatives considered

- **A full temporal logic language.** Rejected: compliance staff could not safely edit it.
- **Ask the LLM to judge the order.** Rejected: less repeatable, and code does this exactly.
