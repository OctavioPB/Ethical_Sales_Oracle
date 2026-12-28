# ADR-012 — Live Agent Prompts

**Status:** Proposed  
**Date:** 2026-12-28  
**Phase:** 4 · **Effort:** Medium · **Depends on:** ADR-007, ADR-010  
**Decision needed from:** Compliance, HR and staff representatives, DPO  
**Research:** [4.8](../RESEARCH.md#48-live-agent-prompts)

## Context

Only supervisors see alerts. The person who could fix a missing warning during the call, the agent, is not told.

## Decision

Show the agent a short prompt when a required warning is pending, for example: _"You mentioned past returns. Give the past-performance warning."_

- **Missing warnings only.** No prompts about tone, and none that accuse the agent.
- **One prompt at a time**, which disappears once the warning is given.
- **Fixed wording**, approved by Compliance and stored in YAML. Never written by the LLM.
- **Own call only.** Agents see their own prompts and nothing else: no score, no alerts, no other calls.
- **Record everything:** shown, warning given, or not given.
- **Supervisor alerts continue as before.** A prompt never replaces an alert.

### Access changes

The API refuses the `agent` role, and live events go to every connected user. Before agents can connect:

1. Put supervisors and each agent in separate Socket.io rooms, and send events only to the right room.
2. Link the agent's login to the `agent_id` on the call. That ID is pseudonymous, so the DPO must approve where the link is kept.

## Build steps

1. Separate rooms and access tests. This is worth doing even without prompts.
2. Compliance approves the prompt wording in both languages.
3. Agent page, with one prompt and nothing else.
4. Shadow mode: record when prompts would appear, and have Compliance review a sample.
5. Pilot with volunteers, then a comparison under ADR-015.

## Test plan

| Test                                                                 | Pass condition                                                             |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **Agent connection tries to receive scores, alerts or another call** | Nothing received                                                           |
| Agent token on every existing endpoint                               | 403                                                                        |
| Warning given just before the prompt would appear                    | No prompt                                                                  |
| Two warnings pending                                                 | One prompt at a time, in the order Compliance has set                      |
| Lost connection                                                      | Old prompts cleared; page shows that prompts are unavailable               |
| End of the trigger phrase to the prompt on screen                    | 8 s or less at the 95th percentile                                         |
| Screen reader, keyboard and colour contrast                          | Meets WCAG 2.1 AA                                                          |
| **Pilot against comparison group**                                   | Share of calls with a missing warning, reported with a confidence interval |

**Done when** the pilot shows fewer missing warnings, and agents report that the prompts do not disrupt calls.

## Consequences

- Moves ESO from reporting problems to preventing them.
- Competitors already sell live prompts. Our difference is measured accuracy and the audit record.
- Agents may read out warnings mechanically. ADR-013 looks at whether customers understood.
- Prompt records are data about employees. Use them for coaching, not discipline, unless counsel approves.

**Rollback:** turn off prompts by desk.

## Alternatives considered

- **Spoken prompts in the agent's ear.** Rejected: distracting, and hard to test.
- **Prompt on every risk type.** Rejected for the first version: too many prompts will be ignored.
