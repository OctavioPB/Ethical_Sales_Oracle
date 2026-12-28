# ADR-007 — Live Scoring Path

**Status:** Proposed  
**Date:** 2026-12-28  
**Phase:** 2 · **Effort:** Large · **Depends on:** ADR-004 phase 0  
**Amends:** [ADR-001](ADR-001-stt-provider.md), for live calls only  
**Decision needed from:** Engineering Lead, telephony provider, DPO  
**Research:** [4.2](../RESEARCH.md#42-a-streaming-pipeline)

## Context

ESO's main promise is alerts during the call. Today the pipeline starts after the call ends, audio arrives in 15-second chunks, and the live audio connection is a placeholder. The load test injects finished scores, so real latency has never been measured.

## Decision

Add a live path beside the post-call pipeline. The live path **alerts**; the post-call pipeline still produces the **official score**.

```mermaid
flowchart LR
  T[Telephony<br/>2 channels] --> I[ingestion<br/>short frames]
  I --> K1[(eso.audio.*)]
  K1 --> S[live-scorer<br/>speech, redaction, rules]
  S --> K2[(eso.events.risk)]
  K2 --> API[API] --> D[Dashboard]
  K1 --> P[eso_stt_v1<br/>after the call]
  P --> F[(Official score)]
```

- **Separate channels.** Ask the telephony provider for agent and customer on separate channels. `CallSession` already accepts two. For mixed audio, fall back to live speaker separation and mark the labels as unreliable.
- **Short frames.** Send frames of about 500 ms instead of 15 seconds.
- **One new service, `services/live-scorer`.** A Python Kafka consumer that reuses the existing redactor and rules. Messages are keyed by call ID, so each call is processed in order. After a crash it replays the call from Kafka.
- **Redact before publishing.** No unredacted text leaves the service's memory. Hold back a short tail so a number split across two segments is still caught.
- **Stable text only.** Alert only on text the speech model has finalised.
- **The LLM never delays an alert.** Rules alert immediately. ADR-008 may add an LLM opinion afterwards.
- **Provisional alerts.** Events carry `source: live` and a stable ID. The post-call run confirms or withdraws each one, and both outcomes are kept.

### Latency budget

Targets to test, not measurements:

| Step                               | 95th percentile |
| ---------------------------------- | --------------- |
| Capture and send a frame           | 0.7 s           |
| Speech recognition to final text   | 3.0 s           |
| Redaction and rules                | 0.3 s           |
| Kafka, API and WebSocket           | 1.0 s           |
| **Total**                          | **5.0 s**       |
| Margin to the 8-second requirement | 3.0 s           |

### Choosing the speech model

Compare Voxtral Realtime, Nemotron 3.5 streaming, Azure streaming and Whisper (as the baseline) on the same test audio. Score each on:

- word error rate, in English and Spanish, by accent group;
- **recall of the phrases our rules depend on**, which matters more than overall accuracy;
- invented words during silence;
- delay to final text, cost, and whether it can run in the EU.

Record the result as an update to ADR-001.

## Build steps

1. **Feasibility test first:** get a two-channel feed from the telephony provider. If this fails, revisit this ADR before building further.
2. Test audio and the speech model comparison.
3. A replay tool that plays recorded audio into ingestion at normal speed.
4. Live audio input and short frames in `services/ingestion`.
5. `live-scorer` in shadow mode.
6. Provisional alerts in the API and dashboard, with confirm and withdraw.
7. Real load test, then a pilot desk.

## Test plan

| Test                                                  | Pass condition                                                                               |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **End-to-end latency** using the replay tool          | 8 s or less at the 95th percentile, from the end of the spoken phrase to the alert on screen |
| **Load:** 500 calls replayed as real audio for 30 min | Same latency target; no dropped calls                                                        |
| Kill `live-scorer` during a call                      | Resumes without lost or duplicate alerts                                                     |
| Kafka or speech service unavailable                   | Ops alert raised; the post-call score still arrives                                          |
| Live path against post-call path on the same audio    | Differences reported per rule; every live-only alert resolved                                |
| Account number split across two segments              | Never appears in Kafka, logs or the database                                                 |
| Every call that started                               | Has an official score or an ops alert                                                        |

**Done when** the latency and load tests pass, and one pilot desk has run for two weeks with no call left unaccounted for.

## Consequences

- "While the call is still live" becomes true. Until then, marketing should describe it as planned.
- Speech is processed twice, so compute costs rise. GPU capacity must be sized from the load test.
- "Pause call" only records an action today. Really pausing a call needs a telephony control interface, which is a separate decision.

**Rollback:** switch off `live-scorer`. Post-call scoring is unaffected.

## Alternatives considered

- **Shorter chunks through Airflow.** Rejected: Airflow is built for batch jobs, not for work every half second.
- **Replace the post-call pipeline.** Rejected: the full recording gives a better transcript, and it is the safety net if the live path fails.
- **Apache Flink or similar.** Rejected for now: a Kafka consumer is enough at 500 calls. Revisit if state or scale outgrows it.
