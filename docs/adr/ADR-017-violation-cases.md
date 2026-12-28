# ADR-017 — Violation Cases, from Finding to Resolution

**Status:** Proposed  
**Date:** 2026-12-28  
**Type:** New feature  
**Phase:** 3 (steps 1 to 3 can start once ADR-006 is live) · **Effort:** Medium · **Depends on:** ADR-006; ADR-014 for sealed evidence  
**Decision needed from:** Compliance (process and deadlines), DPO, HR and staff representatives

## Context

ESO shows that something went wrong on a call, then stops. A supervisor can alert the agent, record a pause or leave a note, and Compliance can export a report. Nothing records whether the finding was confirmed, whether the customer was contacted or whether anyone checked for similar calls.

That gap matters. A regulator or auditor is likely to ask what the firm **did** about a violation. An ESO record showing a Critical score and no follow-up could count against the firm.

## Decision

Add cases: one record that follows a violation to its resolution.

```mermaid
stateDiagram-v2
  [*] --> Open
  Open --> Investigating
  Investigating --> ActionNeeded: breach confirmed
  Investigating --> Closed: no breach
  ActionNeeded --> AwaitingApproval: actions done
  AwaitingApproval --> Closed: second person approves
  AwaitingApproval --> ActionNeeded: more work needed
  Closed --> Investigating: reopened
```

- **Opening.** Compliance opens a case from a call or a review. A violation confirmed under ADR-006 creates a draft case. **A score alone never opens one**, because scores can be wrong.
- **Listen first.** A breach cannot be confirmed until someone records that they checked the firm's own recording, or explains why it was unavailable. Speech-to-text can invent words.
- **Actions.** Contact customer, compensate, coach agent, correct script, escalate, or none, each with an owner and a due date. ESO records decisions. It does not contact customers or regulators.
- **Similar calls.** Suggest other calls with the same rule on the same desk and in the same period, so one finding can reveal a wider problem. A person decides which to add.
- **Two people.** Whoever investigated cannot approve the closure.
- **History is append-only.** Every change is a new row in `case_events`. The current state is calculated from it.
- **Evidence pack.** Export the case with its call, review, rule and model versions, actions and dates, plus the ADR-014 proof once available.

### Privacy and access

| Topic             | Rule                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------- |
| Access            | `compliance` role only. A supervisor can be asked for a comment, but does not see the case                           |
| Customer identity | Not stored. Keep only a reference to the firm's CRM or complaints system                                             |
| Agent data        | No automatic penalties and no case counts per agent. Use beyond coaching needs HR and legal approval                 |
| Retention         | An open case or legal hold pauses the 7-year clean-up for that call only. Closing or lifting it resumes the clean-up |

## Build steps

1. Compliance defines outcomes, deadlines and who may approve.
2. `cases` and `case_events` tables, state rules and API, with role tests.
3. Case list and case page, following `BRAND.md`.
4. Due-date reminders, similar-call suggestions and evidence export.
5. Legal hold in the retention job.
6. dbt model `fct_case_outcomes`, at desk level: time to close, overdue cases and outcomes.

## Test plan

| Test                                                                       | Pass condition                                           |
| -------------------------------------------------------------------------- | -------------------------------------------------------- |
| Every allowed and forbidden change of state                                | Only the allowed ones succeed                            |
| Investigator tries to approve their own case, including by direct API call | Refused                                                  |
| Confirming a breach without a recording check or a reason                  | Refused                                                  |
| Supervisor, agent and anonymous requests                                   | Refused (403, 403, 401)                                  |
| Two people update a case at the same moment                                | One succeeds; the other is told to reload                |
| Attempt to change or delete case history in the database                   | Refused                                                  |
| Retention job on a call with an open case, a closed case and no case       | First kept; other two cleared                            |
| Evidence pack compared with the database                                   | Every field matches, including versions and times        |
| Due date passes, including across a change to summer time                  | One reminder, at the right time                          |
| Trial: Compliance takes 10 synthetic cases from finding to closure         | Completed without help, and gaps in the process recorded |

**Done when** Compliance has handled its first 20 real cases in ESO and an internal auditor can follow each one using only the evidence pack.

## Consequences

- ESO covers the whole path from detection to resolution, which strengthens its case with compliance buyers.
- Confirmed cases add reliable labels for ADR-008 and ADR-009. They are not a random sample, so they must not be used alone to estimate the miss rate.
- Overdue cases become visible evidence too. Firms need enough staff to keep up before switching this on.
- Some firms already have a case system. For them, the export and an API link may be enough.

**Rollback:** hide the feature. Existing cases stay readable and exportable, and legal holds stay in force.

## Alternatives considered

- **Integrate with ServiceNow, Jira or a similar tool only.** Rejected as the first step, because each firm uses a different one. **Ask the pilot customer first:** if they already have a system, build the link before the case page.
- **Extend interventions with more actions.** Rejected: interventions are quick actions by supervisors during a call. Cases need a different role, approval and deadlines.
- **Open a case for every Critical score.** Rejected: false alarms would flood Compliance and wrongly implicate agents.
