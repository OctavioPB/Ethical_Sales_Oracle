# ADR-014 — Tamper-Evident Audit Trail

**Status:** Proposed  
**Date:** 2026-12-28  
**Phase:** 3 (can start after phase 0) · **Effort:** Small to medium · **Depends on:** ADR-004 prerequisites 3, 4 and 5  
**Decision needed from:** DPO, Compliance, security lead  
**Research:** [4.10](../RESEARCH.md#410-tamper-evident-audit-trail)

## Context

ESO describes its audit tables as append-only and stores hashes of LLM prompts and responses. Nothing outside the database backs this up: someone with write access could change a record and its hash together.

## Decision

Seal audit records daily in a Merkle tree and store the seal where ESO's administrators cannot change it.

- **What is sealed:** scores with their detector version, risk events, LLM audit records, interventions, false-positive flags and reviews.
- **How:** each record is converted to a fixed text form and hashed with SHA-256 and its own random salt. A daily job, `eso_audit_seal_v1`, adds the day's hashes to the tree and records the root.
- **Use the published design.** Follow the Certificate Transparency tree (RFC 6962) and test against its published examples. Do not invent our own.
- **Where the root goes:** storage with write-once retention, in a separate account with separate administrators.
- **How it is checked:** a small command-line tool that an auditor can run. It confirms that a record is included and that later trees only add to earlier ones.

### Personal data

Transcript text must be cleared after 7 years, but a sealed hash cannot be removed.

- Hash personal text fields separately, each with its own salt.
- When the retention job clears the text, it deletes the salt too. The seal stays valid, and the remaining hash can no longer be checked against a guess.
- The existing `prompt_hash` has no salt. The DPO should decide whether it must also be cleared.

## Build steps

1. DPO confirms the salt approach.
2. Fixed text format, hashing library and published test examples.
3. `audit_leaves` and `audit_roots` tables, with insert-only database permissions.
4. Daily job, with an ops alert if it is late.
5. Write-once storage and the verification tool.
6. Weekly automatic check of a random sample.

## Test plan

| Test                                                             | Pass condition                                  |
| ---------------------------------------------------------------- | ----------------------------------------------- |
| Published RFC 6962 examples                                      | Exact match                                     |
| Change, delete, insert or reorder one sealed record              | Verification fails and names the day            |
| Change a record **and** its stored hash                          | Fails against the external root                 |
| Clear a transcript and its salt after 7 years                    | Tree still verifies; text cannot be recovered   |
| Same record sealed on different machines                         | Same hash for the same salt                     |
| Record written during sealing or arriving late                   | Sealed once, on that day or the next            |
| Job fails for a day                                              | Ops alert; the next run catches up without gaps |
| Application database user tries to update or delete a sealed row | Refused                                         |

**Done when** someone outside the team verifies a sample using only the tool and the external root.

## Consequences

- Third parties can check that records have not changed since they were sealed.
- It cannot prove a record was correct when written, or detect changes made **before** the daily seal. Seal hourly if that gap matters.
- Losing access to the external storage would end the proof, so its access needs its own recovery plan.

**Rollback:** stop the job. Earlier seals stay valid.

## Alternatives considered

- **Blockchain.** Rejected: more cost and complexity for the same proof.
- **Write-once storage for every record.** Rejected: it conflicts with clearing personal data.
- **Database permissions only.** Needed, but they do not constrain administrators.
