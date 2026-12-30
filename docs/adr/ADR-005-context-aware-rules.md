# ADR-005 — Context-Aware Detection Rules

**Status:** Proposed. Built; awaiting Compliance approval  
**Date:** 2026-12-28  
**Phase:** 1 · **Effort:** Small · **Depends on:** nothing  
**Research:** [4.1](../RESEARCH.md#41-speaker-negation-and-context-aware-rules)

## Context

The rules matched phrases without looking at who spoke or whether the sentence denied the claim. In our probe they flagged all 8 compliant sentences, and an address-change call scored 48, Medium.

## Decision

All wording stays in the YAML rule files, so compliance staff can still edit it.

| Situation                                                                  | Behaviour                                                               |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| The sentence denies the claim ("not a guaranteed return")                  | Ignored, through a rule's `denied_by` patterns                          |
| The denial is undone ("... except ours", "... after today")                | Flagged, through `denial_exceptions`                                    |
| The denial is inside an agent's question                                   | Flagged                                                                 |
| The customer asks a question                                               | Ignored                                                                 |
| The customer makes a statement                                             | Ignored only if the call supports the speaker labels; otherwise flagged |
| The customer reads out a disclaimer                                        | Does not count as given                                                 |
| The agent denies or skips a warning ("you do not need independent advice") | Does not count as given, through `denied_by` and `denied_after`         |
| The call never touches on investing                                        | Disclaimers not required, through `applies_when`                        |
| The call contains any violation, or has no transcript                      | All disclaimers required                                                |

**Speaker labels (added 2026-12-30).** ESO calls whoever talks first the agent. Customer statements are ignored only when at least two lines on the agent side use agent wording ("I'm calling from", "our fund") and the customer side does not. A customer line that itself sounds like the agent is still flagged. The wording is in `rules/speaker_cues.yaml`.

**Denied warnings (added 2026-12-30).** For independent advice and suitability, mentioning the words is no longer enough: the agent must recommend the advice, or say that the assessment is needed or will be done.

When in doubt, the rules flag. A false alarm costs a review; a miss hides a violation.

## Build steps

1. ~~Extend the matcher, the disclaimer checker, the rule loader and the schema.~~ Done on the branch.
2. Compliance reviews the new patterns and test sentences.
3. Once ADR-007 provides separate audio channels, ignore all customer speech.

## Test plan

| Test                                                      | Pass condition                        | Status        |
| --------------------------------------------------------- | ------------------------------------- | ------------- |
| Compliant sentences and customer questions from the probe | None flagged                          | Passes        |
| 18 violations worded to look like denials or questions    | All flagged                           | Passes        |
| Known mis-selling scripts                                 | Score 86 or more                      | Passes        |
| Mis-selling script with agent and customer labels swapped | Score 86 or more                      | Passes        |
| Every example sentence in the rule files                  | Behaves as its file says              | Passes        |
| Challenge set written by someone else                     | Results reported; no fixed target yet | To do         |
| Reviewed calls, old rules against new                     | Fewer false alarms, recall no worse   | Needs ADR-006 |

The 2026-12-30 changes were also tried on three sets of new sentences. The patterns were adjusted after each set, so only the first result on each set is a fair figure:

| Set | Denied warnings wrongly accepted | Proper warnings wrongly rejected | Calls with swapped labels hidden |
| --- | -------------------------------- | -------------------------------- | -------------------------------- |
| 1   | 13 of 16                         | 1 of 18                          | 1 of 8                           |
| 2   | 13 of 16                         | 5 of 16                          | 1 of 6                           |
| 3   | 4 of 12                          | 1 of 12                          | 0 of 5                           |

The sentences were written by the author of the patterns, so they do not give a rate for real calls.

## Consequences

- Subtle denials still pass as warnings, for example "Only a pessimist would say your capital is at risk".
- A proper warning in unusual words can be reported as missing. That costs 12 points and a review.
- A customer who speaks first and uses agent wording could still cause a violation to be missed. Separate audio channels (ADR-007) remove the guess.
- On short calls with little agent wording, customer statements are still flagged.

- Far fewer false alarms on the cases tested. The effect on real calls is unknown until ADR-006 measures it.
- The rules still miss reworded violations (0 of 10 in the probe). ADR-008 addresses that.
- Denial patterns are a new way to hide a violation by mistake, so each new pattern needs a test showing what it must still catch.

**Rollback:** to undo only the 2026-12-30 changes, delete `speaker_cues.yaml` and restore the earlier `missing_disclaimers.yaml`. To undo everything, also remove the `denied_by` and `applies_when` entries from the YAML files. The previous behaviour returns, except that customer questions and customer-spoken disclaimers are still handled as above.

## Alternatives considered

- **Ignore all customer speech now.** Still rejected: ESO assumes the first speaker is the agent, so one wrong guess would hide every violation on the call.
- **Use a language parser to find negation.** Rejected for now: slower and harder for compliance staff to check than visible patterns.
