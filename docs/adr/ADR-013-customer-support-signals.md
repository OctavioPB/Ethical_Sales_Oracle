# ADR-013 — Customer Support Signals

**Status:** Proposed. **Blocked** until the DPO completes an impact assessment  
**Date:** 2026-12-28  
**Phase:** 4 · **Effort:** Medium · **Depends on:** ADR-006, ADR-008  
**Decision needed from:** DPO, Compliance, legal counsel  
**Research:** [4.9](../RESEARCH.md#49-vulnerability-and-understanding-signals)

## Context

ESO checks whether the agent broke a rule, not whether the customer understood or needed help. The FCA has said that most firms cannot effectively monitor outcomes for vulnerable customers. Evidence that software can detect this on calls is still early, and the data is sensitive.

## Decision

If the DPO approves, detect two signals from the **words** customers use:

| Signal                      | Examples                                                                         |
| --------------------------- | -------------------------------------------------------------------------------- |
| **May need support**        | Mentions bereavement, illness, job loss, or difficulty following                 |
| **May not have understood** | Repeats a question, restates a key fact wrongly, agrees straight after confusion |

Limits built into the design:

- **Words only.** Never tone, stress or emotion.
- **A prompt to help, not a label.** Staff see "Consider checking the customer has understood", with the quote.
- **Separate from risk.** Signals go in their own `support_signals` table. They never affect the risk score, never go to the risk topic, and are never used for sales.
- **Do not store the reason.** Record "may need support", never "bereaved" or "ill".
- **Restricted access and a short retention period**, both set by the DPO.
- **People decide.** Nothing happens automatically.

## Build steps

1. **DPO impact assessment and legal basis**, covering health data. Nothing is built before this.
2. Definitions and a review guide, written with Compliance and people experienced in supporting vulnerable customers.
3. Synthetic examples and a first detector, tested offline.
4. Shadow run, with results visible only to trained reviewers.
5. Post-call use on one desk. Consider live use only after that.

## Test plan

| Test                                                               | Pass condition                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Agreement between two trained reviewers                            | Kappa of 0.6 or more. **If people cannot agree, do not build a detector** |
| Precision and recall on reviewed calls                             | Reported with intervals; limits set by Compliance beforehand              |
| Results by language, accent and, where lawful, age group           | No group clearly worse                                                    |
| Phrases such as "my late husband's pension" or "I'm dying to know" | First detected, second ignored                                            |
| Search of Kafka, logs, risk tables and analytics for signals       | None found                                                                |
| Supervisor and agent access before approval                        | Refused                                                                   |
| Expiry of the retention period                                     | Signals deleted, and the deletion verified                                |

**Done when** Compliance confirms, on reviewed calls, that the signals led to useful support.

## Consequences

- Could move ESO from checking rules to checking customer outcomes, which few firms do well.
- It is the most sensitive feature in this plan. A wrong signal can embarrass or patronise a customer, and a leak could harm them.
- The absence of a signal must never be used as proof that a customer was fine.

**Rollback:** disable the detector and delete the table.

## Alternatives considered

- **Voice-based emotion detection.** Rejected: legally risky, and unreliable across accents and cultures.
- **Let the LLM comment freely on the customer.** Rejected: it would create unstructured sensitive data.
