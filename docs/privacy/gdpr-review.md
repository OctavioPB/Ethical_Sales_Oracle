# GDPR Privacy Review — Ethical Sales Oracle

**Review date:** 2026-05-16  
**Reviewer:** Security / Compliance team  
**Scope:** All personal data processed by ESO from call audio ingestion through 7-year archival

---

## 1. Legal Basis

| Data Subject                | Category                     | Legal Basis (GDPR Art. 6)                                         |
| --------------------------- | ---------------------------- | ----------------------------------------------------------------- |
| Customer (call participant) | Voice recordings, transcript | Art. 6(1)(c) — legal obligation (MiFID II call recording mandate) |
| Customer                    | Risk score, flagged phrases  | Art. 6(1)(c) — same regulatory obligation                         |
| Sales agent                 | Voice (diarised), utterances | Art. 6(1)(b) — employment contract; Art. 6(1)(c) — regulatory     |
| Supervisor                  | Intervention records         | Art. 6(1)(b) — employment contract                                |

All processing is covered by a regulatory obligation. No consent is required, but data subjects must be informed via privacy notice before calls begin (out of scope for this system; handled by the contact centre operator).

---

## 2. Data Inventory

| Data Element                       | Where Stored                                 | Retention                      | Encryption at Rest             |
| ---------------------------------- | -------------------------------------------- | ------------------------------ | ------------------------------ |
| Raw audio stream                   | Kafka topic (`eso.audio.*`)                  | 30 days (purged via DAG)       | Yes — Kafka at-rest encryption |
| Call transcript (utterances)       | PostgreSQL `utterances` table                | 7 years then anonymised        | Yes — Postgres encryption      |
| Risk scores + events               | PostgreSQL `call_risk_scores`, `risk_events` | 7 years                        | Yes                            |
| LLM prompt hash + response hash    | `llm_prompt_audits`                          | 7 years                        | Yes                            |
| LLM rationale text                 | `llm_prompt_audits.rationale_text`           | 7 years then anonymised        | Yes                            |
| Call reviews and review notes      | `call_reviews`, `review_findings.note`       | 7 years; notes then anonymised | Yes                            |
| Interventions (supervisor actions) | `interventions` table                        | 7 years                        | Yes                            |
| Agent/supervisor IDs (Auth0 sub)   | All tables referencing actors                | As per HR policy               | Yes                            |

---

## 3. PII Redaction Coverage

The `PiiRedactor` class (`services/nlp-engine/pii_redactor.py`) redacts the following before storing utterances:

| PII Type                                                      | Detection Method                                                     | Redaction Token | Status         |
| ------------------------------------------------------------- | -------------------------------------------------------------------- | --------------- | -------------- |
| Person names                                                  | spaCy NER, English and Spanish models                                | `[NAME]`        | ✅ Implemented |
| Phone numbers                                                 | Regex (international + domestic)                                     | `[PHONE]`       | ✅ Implemented |
| IBANs                                                         | Regex (ISO 13616 format)                                             | `[IBAN]`        | ✅ Implemented |
| Account / card numbers (8–19 digits)                          | Regex                                                                | `[ACCOUNT]`     | ✅ Implemented |
| Email addresses                                               | Regex, written or spoken ("john at example dot com")                 | `[EMAIL]`       | ✅ Implemented |
| National ID numbers (NIF, NIE, US SSN, UK National Insurance) | Regex, plus any number introduced as an ID or passport               | `[NATIONAL_ID]` | ✅ Implemented |
| Dates of birth                                                | Dates next to a birth phrase, or in one of the 3 utterances after it | `[DOB]`         | ✅ Implemented |

### Known Limits

ESO-PII-002 (emails), 003 (national IDs) and 004 (dates of birth) are closed for new calls. What can still get through:

- **Calls stored before this change** keep any email, ID or date of birth they contain. Redacting them needs a one-off job.
- **Names:** detection uses an English or a Spanish model, chosen by the language spoken. Some names are still missed, above all names in other languages and names transcribed in lower case.
- **Spelled-out details:** emails read letter by letter, and ID numbers read as words.
- **Other national IDs** (for example French or German) are caught only when introduced as an ID or passport number.
- **Dates of birth** given with no birth phrase in the same utterance or the 3 before it.
- **Postal addresses** are not redacted.

When in doubt the redactor removes too much: a date near the word "born" may be replaced even if it is not a date of birth.

---

## 4. Data Minimisation

- **Audio** deleted after 30 days via `eso_data_retention_v1` DAG — only the transcript (already redacted of PII) is retained long-term.
- **LLM prompt/response hashes** — only SHA-256 hashes are stored, not the full prompt or LLM response text (which may contain transcript excerpts).
- **Rationale text** — derived from PII-redacted utterances before the LLM call; stored in `rationale_text` after redaction.

---

## 5. Data Subject Rights (GDPR Art. 15–22)

| Right                   | Mechanism                                                                                                              | Status                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Access (Art. 15)        | Compliance officer exports PDF report (`GET /api/calls/:id/report`)                                                    | Partial — covers call-level data; no subject-level aggregation view yet |
| Erasure (Art. 17)       | 7-year mandatory retention overrides erasure for regulatory calls; post-retention: `anonymise_expired_transcripts` DAG | ✅ Post-retention anonymisation implemented                             |
| Rectification (Art. 16) | N/A — transcript is a factual record                                                                                   | N/A                                                                     |
| Restriction (Art. 18)   | Not implemented                                                                                                        | ❌ Gap — P3                                                             |
| Portability (Art. 20)   | Not implemented                                                                                                        | ❌ Gap — P3                                                             |

---

## 6. Data Transfers

All data is processed within the EU (AWS `eu-west-1` or equivalent). The Claude API call (LLM scoring) sends a **PII-redacted** transcript excerpt to Anthropic's API. Anthropic's DPA covers this transfer under Standard Contractual Clauses.

---

## 7. Retention Schedule

| Data                    | Trigger                        | Action                                                                                                                                                                                              |
| ----------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Audio (Kafka)           | 30 days after `calls.ended_at` | Purge event emitted to `eso.retention.audio-purge`; `audio_purged_at` stamped                                                                                                                       |
| Transcripts / risk data | 7 years after `calls.ended_at` | Overwritten with `[REDACTED — retention period expired]`: `utterances.utterance`, `risk_events.utterance`, `risk_events.matched_phrase`, `llm_prompt_audits.rationale_text`, `review_findings.note` |

DAG: `infra/airflow/dags/eso_data_retention_v1.py` — runs daily at 02:00 UTC. Calls without an `ended_at` expire from `started_at`.

Not covered: free text written by supervisors (intervention notes and false-positive reasons). The DPO needs to decide how long it is kept.

Call reviews (ADR-006) record which compliance officer judged which call. The DPO needs to approve this before the first real review.

---

## 8. Next Steps

| Item                                               | Priority | Owner    | Target         |
| -------------------------------------------------- | -------- | -------- | -------------- |
| Redact emails, IDs and birth dates in stored calls | P1       | NLP team | Before go-live |
| Subject-level data access view                     | P3       | API team | Sprint 10      |
| Data processing register (ROPA) entry              | —        | DPO      | Before go-live |
