# ADR-011 — Product Claim Checking

**Status:** Proposed  
**Date:** 2026-12-28  
**Phase:** 4 · **Effort:** Medium · **Depends on:** ADR-006, ADR-008  
**Decision needed from:** Product Owner (source of approved documents), Compliance  
**Research:** [4.7](../RESEARCH.md#47-product-claim-checking)

## Context

The README lists off-script product claims as a detected category, but no rule detects them. Calls are not linked to a product, and ESO holds no approved product documents.

## Decision

Compare what agents say about a product with the document that was approved **on the date of the call**.

1. **Store documents by version.** `products` and `product_documents` hold the text, validity dates, file hash and approver. Documents are never edited in place.
2. **Link the call.** Add an optional `product_id` to `calls`, from the CRM or the telephony system. **Never guess it from the conversation.**
3. **Check numbers with code.** Extract returns, fees, terms and minimums, including spoken forms such as "eight percent" and "ocho por ciento", and compare them with structured values Compliance has approved.
4. **Check other claims with a model.** Find the relevant passage, then classify the claim as supported, contradicted or not found. Compare MiniCheck, run in-house, with the LLM and use the better one.

| Result                 | Action                                                                 |
| ---------------------- | ---------------------------------------------------------------------- |
| Contradicted           | `OFF_SCRIPT_CLAIM` alert showing the quote beside the document passage |
| Not found              | Shown to reviewers only; no alert                                      |
| Supported              | Recorded                                                               |
| No product or document | Call marked **"claims not checked"**, and counted in reports           |

## Build steps

1. Confirm a reliable source for the product on each call. **If there is none, stop here.**
2. Tables, upload with Compliance approval, and access rules.
3. Number checking for one product, in shadow mode.
4. Text claims, after the model comparison.
5. Side-by-side evidence in call detail, and coverage reporting.

## Test plan

| Test                                                                                 | Pass condition                                             |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Spoken numbers in English and Spanish: percentages, ranges, "per year" or "in total" | All read correctly, or reported as unclear                 |
| Document changed between two calls                                                   | Each call is checked against the version valid on its date |
| Call without a product                                                               | "Claims not checked"; never shown as compliant             |
| At least 200 synthetic claims on realistic transcripts                               | Precision and recall per result, for both models           |
| Agent rounds a figure ("about four percent" for 3.9%)                                | Follows the tolerance Compliance has set                   |
| Customer states a wrong number                                                       | No alert against the agent                                 |
| Contradictions found on reviewed calls                                               | False alarms within the limit Compliance has agreed        |

**Done when** the README's off-script category works for one real product at the agreed false-alarm limit.

## Consequences

- Delivers a category we already advertise. **Until then, correct the README.**
- Compliance takes on the upkeep of product documents. Out-of-date documents would cause false accusations.
- Key Information Document rules are changing under the PRIIPs reform, so avoid hard-coding their layout.

**Rollback:** disable the step. Stored documents are unaffected.

## Alternatives considered

- **Put the whole document in the LLM prompt.** Kept as the comparison baseline. It costs more per call, and it is weaker on numbers than plain code.
- **Alert on "not found".** Rejected: ordinary conversation is full of statements no document contains.
