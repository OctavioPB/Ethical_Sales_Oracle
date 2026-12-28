# ADR-016 — Rule Packs by Market, with a Preview before Approval

**Status:** Proposed  
**Date:** 2026-12-28  
**Type:** Improvement  
**Phase:** 2 · **Effort:** Medium · **Depends on:** ADR-004 prerequisite 5; ADR-006 for precision figures  
**Decision needed from:** Compliance (owner of each pack), Product Owner (order of markets)

## Context

ESO is described as covering Spain, the UK, the US and EU pharma. The code applies one set of rules to every call:

- Every rule file is marked `sector: banking` and `jurisdiction: EU`. The loader reads both fields, but **nothing uses them**, so a US call is checked against EU banking rules.
- There are no insurance or pharma rules, although both sectors are advertised.
- Each rule has fewer Spanish phrases than English ones, usually two or three against four to nine.
- The Azure speech client is fixed to `en-US`, and names are redacted with an English language model.
- Nobody can see what a rule change would do before it is released. Changes apply only to future calls.

Adding a market today would mean changing rules that other markets already depend on.

## Decision

### Part A: choose rules by market

- **Packs.** Move rules to `rules/packs/{jurisdiction}/{sector}/`, with a small `common` pack for claims that no market allows.
- **Each desk has a market.** A configuration file maps `desk_id` to jurisdiction, sector and expected languages. Region is not enough: `EU` does not say whether Spanish law applies.
- **Detect the language per call**, and use the matching speech, redaction and rule settings.
- **Say when a call was not checked.** If a desk has no market, apply `common` and raise an ops alert. If a language has no approved pack, mark the call **"not fully checked"**. Never report it as low risk.
- **Every pack has a named Compliance owner and a review date.** A pack past its date raises a reminder, but keeps running.

### Part B: preview a change before approving it

A command, and later a dashboard page, runs a proposed pack against recent calls and compares it with the current one:

| The preview shows                                        | Why                                      |
| -------------------------------------------------------- | ---------------------------------------- |
| Calls newly flagged and no longer flagged, by rule       | Size of the change                       |
| Expected alerts per desk per day                         | Whether supervisors can cope             |
| Precision and recall on reviewed calls, where they exist | Whether it is better, not only different |
| Sample sentences, for the `compliance` role only         | Lets a person judge the wording          |

- It runs inside the production environment on redacted transcripts. It writes no alerts and changes no scores.
- Git stays the source of truth. The pull request includes the preview totals, **never transcript text**, and needs approval from the pack's owner.

## Build steps

1. Move today's rules into packs, with no change in behaviour.
2. Desk-to-market configuration, and the "not fully checked" state in the API and dashboard.
3. Language detection, configurable speech language and a Spanish redaction model.
4. Preview command, then the summary in pull requests.
5. First new market. We recommend **UK banking**, the closest to the current rules, to prove the process.
6. Preview page in the dashboard.

## Test plan

| Test                                                                  | Pass condition                                                         |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Step 1: regression suite and sample calls, before and after the move  | Identical findings and scores                                          |
| Same sentence on desks in two markets                                 | Each gets its own pack's result                                        |
| Desk with no market                                                   | `common` applied and an ops alert raised                               |
| Call in an unsupported language, or one that switches language midway | "Not fully checked", or both languages checked; never "Low" by default |
| Spanish names, phone numbers and IDs on synthetic calls               | Redaction recall no worse than in English                              |
| Pack without an owner, review date or test sentences                  | Refused when loading                                                   |
| Preview of an unchanged pack                                          | No differences                                                         |
| Preview of a rule removed on purpose                                  | Lists exactly the calls that lose that finding                         |
| Database and Kafka after a preview                                    | No new alerts, events or scores                                        |
| Pull request output                                                   | Totals only, no transcript text                                        |

**Done when** a second market runs in production, its rules were previewed and approved by a named owner, and results for the first market did not change.

## Consequences

- New markets become additions that cannot break existing ones.
- Compliance can see the effect of a rule before approving it.
- Each pack needs a qualified owner and local legal review. **That is the real cost of a new market, not the code.**
- Until a pack exists, sales material should not claim coverage of that market or sector.
- Similar rules may be repeated across packs. We accept this, because the legal basis differs.

**Rollback:** point the desk to its previous pack version.

## Alternatives considered

- **One rule set with market tags on every phrase.** Rejected: one edit could affect every market, and no single person could approve it.
- **Edit rules in the dashboard and store them in the database.** Rejected for now: we would lose the change history and approval that Git already provides.
- **Translate the English rules automatically.** Rejected as a source of truth. It can suggest phrases for a native-speaking reviewer.
