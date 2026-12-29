# Research: Techniques to Strengthen Ethical Sales Oracle

**Date:** 2026-12-28
**For:** product, engineering and compliance leads deciding what to build next
**Scope:** techniques from AI, engineering and mathematics that would strengthen the value proposition or add features that fit it

---

## 1. Summary

ESO promises three things: every call is checked, violations surface while the call is live, and the evidence stands up to a regulator. The most valuable research is the work that makes those three promises true and provable. New features come second.

**Recommendations, in order:**

1. **Fix detection precision now.** In a small probe, the current rules flagged 8 of 8 compliant sentences and missed 10 of 10 reworded violations (section 2). The first fixes are small.
2. **Build a real live path.** The scoring pipeline starts only after a call ends, so live intervention, the main differentiator, is not possible yet. Streaming speech recognition is now mature enough to support it.
3. **Turn the score into a measured guarantee.** Conformal risk control and random audits would let ESO state its miss rate with a confidence bound. We did not come across a vendor that publishes one, though we did not survey the market in depth.
4. **Then add the features that open new value:** ordered disclosure checks, product-claim checking, live agent prompts, and customer vulnerability and understanding signals.

One boundary applies throughout: **do not infer agents' emotions from their voice.** The EU AI Act prohibits it in the workplace (section 6).

---

## 2. Where ESO stands today

These findings come from reading the code and running the real rule engine on 23 short test inputs on 2026-12-28 (listed in the appendix). The probe is small and hand-written. It shows that these failure types exist, not how often they occur in real calls.

| Promise or need         | What the code does today                                                                                                                                   | Consequence                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Alerts during the call  | `eso_stt_v1` is designed to be triggered after the last audio chunk. The live audio connection in `services/ingestion/src/index.ts` is still a placeholder | No alert can reach a supervisor while the call is live                                   |
| Alert within 8 seconds  | Audio is cut into 15-second chunks                                                                                                                         | A phrase at the start of a chunk waits up to 15 seconds before any processing            |
| 8-second target tested  | The load test injects finished scores, skipping speech-to-text and the LLM                                                                                 | The end-to-end latency has not been measured                                             |
| Catches violations      | Exact phrases and regular expressions                                                                                                                      | Missed 10 of 10 reworded violations, such as "You will definitely make money"            |
| Few false alarms        | No handling of negation                                                                                                                                    | Flagged 8 of 8 compliant sentences, such as "No investment offers a guaranteed return"   |
| Checks the agent        | Rules also run on the customer's words                                                                                                                     | A customer asking "Is this a guaranteed return with zero risk?" scored **100, Critical** |
| Useful risk levels      | All four disclaimer rules apply to every call                                                                                                              | A call to confirm an address scored **48, Medium** before the LLM was consulted          |
| Off-script claims       | Listed in the README as a detected category                                                                                                                | No rule detects them                                                                     |
| Understands context     | The LLM sees agent lines only                                                                                                                              | It cannot see confusion, vulnerability or an unanswered question                         |
| Consistent score        | Final score = the higher of the rule points and the LLM score                                                                                              | A false alarm cannot be corrected by context, and 86 has no measured meaning             |
| Learns from corrections | Supervisors can flag false positives                                                                                                                       | Nothing measures the violations that were missed                                         |

The last row matters most for the business case. `fct_rule_precision` estimates how often alerts are wrong, but **no part of the system can estimate how many violations it misses**. "100% coverage" today means every call is processed, not that every violation is found.

---

## 3. Ranked opportunities

Effort: **S** = contained change to existing code. **M** = new component. **L** = new architecture or external integration.
Evidence: **Strong** = established method or replicated results. **Medium** = published results in a nearby field. **Early** = recent preprints or vendor claims.

| #   | Opportunity                               | Field       | What it adds                                      | Effort | Evidence |
| --- | ----------------------------------------- | ----------- | ------------------------------------------------- | ------ | -------- |
| 1   | Speaker, negation and context-aware rules | AI          | Far fewer false alarms                            | S      | Strong   |
| 2   | Streaming pipeline                        | Engineering | Makes live intervention real                      | L      | Medium   |
| 3   | Meaning-based detection in stages         | AI          | Catches reworded violations, in several languages | M      | Medium   |
| 4   | Measured miss rate                        | Math        | A defensible coverage claim                       | S–M    | Strong   |
| 5   | Calibrated thresholds                     | Math        | Alert levels with a stated error rate             | M      | Strong   |
| 6   | Ordered disclosure checks                 | Math / AI   | "Was the warning given before the commitment?"    | M      | Early    |
| 7   | Product-claim checking                    | AI          | Delivers the off-script category                  | M      | Medium   |
| 8   | Live agent prompts                        | AI          | Prevents violations rather than reporting them    | M      | Medium   |
| 9   | Vulnerability and understanding signals   | AI          | Supports FCA Consumer Duty monitoring             | M      | Early    |
| 10  | Tamper-evident audit trail                | Engineering | Evidence a third party can verify                 | S–M    | Strong   |
| 11  | Agent and desk trend monitoring           | Math        | Early warning without unfair rankings             | S–M    | Strong   |
| 12  | Impact measurement by staged rollout      | Math        | Proof of return on investment                     | S      | Strong   |
| 13  | Smarter reviewer queues                   | AI / Math   | More violations found per review hour             | M      | Medium   |

---

## 4. The techniques

### 4.1 Speaker, negation and context-aware rules

**Idea.** Fix the known errors before adding any model.

- Run detection rules on agent speech only. Keep customer questions as context, not as violations.
- Recognise negation and warnings ("not guaranteed", "no such thing as risk free"), in English and Spanish.
- Apply a disclaimer rule only when it is relevant. For example, require the past-performance warning only if the agent mentioned past returns. MD-001's own description already says this, but the code does not do it.
- Count a disclaimer only when the agent says it. Today the customer saying it also counts.

**Where it fits.** `phrase_matcher.py`, `disclaimer_checker.py`, and a new optional `applies_when` field in the rule schema.

**How to know it works.** Add the appendix sentences to the regression suite. All compliant sentences should pass, and the existing mis-selling scripts must still score 86 or more.

**Watch out for.** Speaker labels come from "whoever speaks first is the agent", which is likely to fail on some inbound or transferred calls. Fix this with separate audio channels (4.2) before relying on speaker filtering.

### 4.2 A streaming pipeline

**Idea.** Score speech as it is spoken, and keep Airflow for the complete post-call review.

- **Speech recognition.** Whisper was not designed for streaming. Voxtral Realtime is an open-weights (Apache 2.0) model covering 13 languages, and its authors report results competitive with Whisper at a 480 ms delay [1]. NVIDIA's Nemotron 3.5 streaming model covers 40 language-locales [2], and a Microsoft benchmark rated its English predecessor the strongest candidate for real-time English on devices [3]. **We found no independent Spanish accuracy figures for either, so test both on Spanish telephone audio.**
- **Speaker separation.** Ask the telephony provider for the agent and customer on separate audio channels. That removes the need to guess who is speaking. Where only mixed audio exists, Streaming Sortformer labels up to four speakers live [4].
- **Processing.** Replace the end-of-call trigger with a long-running Kafka consumer that keeps a rolling state for each call: rules on every phrase, and the LLM only when something looks suspicious.

**Where it fits.** `services/ingestion`, a new streaming consumer, and the existing `eso.events.risk` topic. The dashboard already receives live events.

**How to know it works.** Measure from the end of the spoken phrase to the alert on screen, using recorded test audio at normal speed. Report the 95th percentile against the 8-second target.

**Watch out for.** Live transcripts get revised as more audio arrives. Alert only on stable text, or allow alerts to be withdrawn.

### 4.3 Meaning-based detection in stages

**Idea.** Use three stages, from cheap to expensive:

1. **Rules** for clear-cut phrases. They stay fully explainable.
2. **A small classifier** for reworded violations. SetFit trains one from about 8 examples per class, and its authors report promising results across languages, including Spanish [5]. The `test_fixtures` in the rule files give a starting set.
3. **The LLM** for doubtful cases, with the conversation from both sides.

**Improve the LLM step at the same time:**

- Ask for a decision per rule plus the numbers of the transcript lines that prove it, then check in code that those lines exist and contain the quoted words. A claim without evidence is dropped.
- Use the Claude API's structured outputs instead of parsing free text [6]. They cannot be combined with the API's citations feature [7], so the line-number check has to be ours.
- Avoid relying on the raw 0–100 number. Models cluster around round values on that scale [8] and tend to be overconfident as judges [9].
- Treat the transcript as untrusted. A speaker could say words that act as instructions to the model. OWASP recommends separating and labelling external content [10], and rules should always be able to raise an alert without the LLM.

**Where it fits.** Between `phrase_matcher.py` and `llm_scorer.py`, as prompt version 3 under ADR-002.

**How to know it works.** Compare detection and false-alarm rates for rules alone, rules plus classifier, and all three, on the same labelled calls.

**Watch out for.** Sending customer speech to the LLM increases the personal data shared, so update the GDPR review first.

### 4.4 A measured miss rate

**Idea.** Send reviewers a random sample of calls that ESO did **not** flag. This is the only direct way to learn what the system misses, and it is mostly a process change.

- **Simple version.** If reviewers check 300 randomly chosen unflagged calls and find no violations, then with 95% confidence fewer than about 1% of unflagged calls contain one (the "rule of three": 3 ÷ 300). For 0.5%, the sample is 600.
- **Smaller samples.** Prediction-powered inference combines a few human labels with many model predictions and still gives valid confidence intervals [11]. With very small samples, use a bootstrap variant instead [12].
- **Continuous checking.** Ordinary confidence intervals become invalid if people look at them every day and stop when they like the answer. Confidence sequences stay valid at any stopping time, including for sampling without replacement, which is how audits work [13].

**Where it fits.** A "random audit" review queue, a `call_reviews` table that stores confirmed violations as well as clean calls, and a new dbt model beside `fct_rule_precision`.

**Value.** ESO could tell a regulator: "We check every call, and we estimate with 95% confidence that fewer than X% of unflagged calls contain a violation."

**Watch out for.** Reviewers disagree. Have two people review part of the sample and report how often they agree.

### 4.5 Calibrated thresholds

**Idea.** Choose alert thresholds from labelled calls so that they carry a stated error rate.

Conformal risk control picks a threshold so that the expected miss rate stays below a chosen limit, without assuming the model is accurate [14]. The method needs a minimum amount of data: to promise a miss rate of 5% or less, it needs at least 19 labelled violations even in the best case, and several hundred for a threshold that is useful in practice.

Use it to replace two arbitrary choices: the category points (30, 20, 20, 12) and the "take the higher score" rule. A simple, explainable model such as logistic regression over the rule hits, classifier score and LLM decisions can replace both. Keep a short list of phrases that always raise a Critical alert.

**Where it fits.** `score_aggregator.py`, with thresholds stored and versioned the way prompts already are.

**How to know it works.** On calls from a later month, check that the miss rate stays within the promised limit, overall and for each language and product.

**Watch out for.** The guarantee is an average, and it holds only while new calls resemble the labelled ones. Recalibrate after changes to products, scripts or speech models. A variant designed for continuous monitoring exists, but it is recent [15].

### 4.6 Ordered disclosure checks

**Idea.** Many conduct rules are about order: the risk warning must come **before** the customer commits, and a corrected mistake is different from an uncorrected one. ESO currently checks only whether a phrase appears anywhere.

Temporal logic expresses this precisely, for example: "no commitment until the capital-at-risk warning has been given." A model labels each sentence (warning given, return claimed, customer agreed), and a small deterministic program checks the order. One 2026 study found this approach better than LLM-only judging at detecting violations, even with small labelling models [16]. That work audits AI systems rather than human calls, so ESO would need its own evaluation.

**Value.** Every alert comes with an exact, repeatable reason: "commitment at 04:12, warning at 06:30". It also allows a useful live state: "warning still pending".

**Where it fits.** A new rule type beside the detection and disclaimer rules, written in YAML so compliance staff can still edit it. Start with three or four fixed templates (A before B, A within N minutes of B, A follows B) rather than a full logic language.

### 4.7 Product-claim checking

**Idea.** Compare what the agent says about a product with its approved documents, such as the Key Information Document. This delivers the off-script category the README already lists.

1. Pull out factual claims from agent speech (returns, fees, terms, guarantees).
2. Find the matching passage in the approved document for that product and date.
3. Classify the claim as supported, contradicted or not found.

Small specialised models can do step 3. MiniCheck, with 770 million parameters, matched GPT-4 on its authors' benchmark at roughly 1/400 of the cost [17], and is small enough to run inside the firm's own infrastructure. Its benchmark is written text, so test it on speech.

**Where it fits.** A versioned product document store and a new detection step. It also needs each call linked to the product discussed, which the `calls` table does not hold today.

**Watch out for.** Numbers deserve plain code, not a model: extract "eight percent" and compare it with the document's value.

### 4.8 Live agent prompts

**Idea.** Today the only person who can act is the supervisor. Prompt the agent directly: "You mentioned past returns. Give the past-performance warning." The violation is then fixed during the call.

In a study of over 5,000 customer support agents, AI suggestions raised productivity by 14% on average and 34% for novices [18]. That measured issues resolved, not compliance, so treat it as evidence that agents use live suggestions, not that violations fall.

**Market context.** Vendors such as Balto already sell live disclosure prompts [19], so prompts alone will not differentiate ESO. Prompts with a measured error rate and full audit evidence could.

**Where it fits.** A minimal view for the existing `agent` role, fed by the disclosure state from 4.6. Needs the streaming pipeline (4.2).

**Watch out for.** Too many prompts get ignored. Start with missing warnings only, and record whether each prompt was followed.

### 4.9 Vulnerability and understanding signals

**Idea.** Use what the customer **says** to spot two things the current system cannot see:

- **Possible vulnerability:** mentions of bereavement, illness, job loss, or not following the explanation.
- **Lack of understanding:** repeated questions, wrong playback of key facts, or agreement straight after confusion.

**Why it matters.** In its 2025 review, the FCA found that most firms could not effectively monitor outcomes for customers in vulnerable circumstances [20]. It has also criticised firms for treating sales figures or a lack of complaints as proof that customers understood [21]. This would move ESO from "did the agent break a rule?" to "did the customer get a fair outcome?".

**Evidence is early.** We found vendor claims, notably from Aveni [22], but no public dataset or peer-reviewed benchmark on calls.

**Watch out for.** Health details are special category data under GDPR and need their own legal basis. Show the signal as a prompt to offer support, never as a label on the customer or a sales input. Use words, not tone of voice.

### 4.10 Tamper-evident audit trail

**Idea.** ESO stores hashes of LLM prompts and responses, but anyone with database write access could change both record and hash. Link all audit records in a Merkle tree, the structure behind Certificate Transparency logs. It proves that a record was included and that nothing earlier was altered [23]. Publish the daily root hash somewhere ESO's administrators cannot edit.

**Why it matters.** US broker-dealer rules have accepted an audit-trail alternative to write-once storage since 2023 [24]. The rule does not name Merkle trees; using them to support it is our engineering judgement. ESMA also expects firms to keep records of how AI is used in investment services [25].

**Where it fits.** A small append-only table and a daily Airflow task. Hash scores, rule versions, model versions, interventions and reviews.

**Watch out for.** Transcripts must still be anonymised after 7 years. Hash them with a random salt that is deleted at the same time, so the log stays valid without keeping personal data. Have the DPO confirm the approach.

### 4.11 Agent and desk trend monitoring

**Idea.** Ranking agents by average score punishes those with few calls or harder products. Statistical process control, long used to monitor surgical results, handles this properly:

- **CUSUM charts** detect a sustained change quickly. A comparison in surgery found them better suited to continuous monitoring than funnel plots, possibly with fewer false detections [26].
- **Risk adjustment** accounts for product, language and customer mix. When the mix changes and is not modelled, expected false alarms can almost double [27].

**Where it fits.** A dbt model built on **reviewed** violations, not raw scores, so detector errors do not become agent penalties.

**Watch out for.** This is the feature most likely to bring ESO into the AI Act's high-risk category (section 6). Limit it to coaching, with human review. The analytics database role has no access to `agent_id` (`03_analytics_role.sql`), so start at desk level.

### 4.12 Proving impact by staged rollout

**Idea.** The business case rests on fewer violations, but a before-and-after comparison cannot separate ESO's effect from other changes. A stepped-wedge rollout switches desks on in random order, so desks still waiting act as the comparison group [28].

The key design point is to run ESO silently on every desk first. That gives a baseline and also measures false alarms before anyone sees them.

**Watch out for.** The design is sensitive to trends over time, so the analysis must adjust for calendar period. If desks can be split in half instead, a plain parallel trial is simpler and less prone to bias.

**Value.** A pilot customer gets a measured reduction with a confidence interval, which can support both the sale and the internal business case.

### 4.13 Smarter reviewer queues

**Idea.** Review time is limited, so choose which calls people see. Research on "learning to defer" assigns cases using error costs, each reviewer's strengths and their capacity, and has been tested on fraud alerts with simulated analysts [29].

**Start simpler.** Split each day's reviews into three: highest risk, most uncertain, and random (needed for 4.4). Consider learned assignment only after there are thousands of reviewed calls.

---

## 5. Supporting engineering practices

- **Speech errors are compliance errors.** A 2024 study found that about 1% of Whisper transcripts contained invented phrases [30]. The model has improved since, but one invented "guaranteed" is a false accusation. Store the speech model's confidence, which is not saved with the transcript today, and require a human to listen before any formal action.
- **Check fairness by accent and language.** Five commercial speech systems had almost twice the word error rate for Black speakers as for white speakers in a US study (0.35 against 0.19) [31]. ESO's customers and agents have many accents, so report error rates by group.
- **Use synthetic calls for testing, not for performance claims.** They protect privacy, but current synthetic contact-centre transcripts still differ measurably from real ones, including in hesitations and sentiment [32].

---

## 6. Regulation: limits and opportunities

_This is research, not legal advice. Have counsel confirm each point._

| Topic                         | What we found                                                                                                                                                                                | What it means for ESO                                                                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Emotion recognition           | Prohibited in the workplace by AI Act Article 5(1)(f). Commission guidelines reportedly use call-centre voice tracking of employees as an example [33]                                       | Do not analyse agents' tone or stress. Tracking only customers' emotions is treated differently, but shared audio makes this risky, so avoid it |
| High-risk AI                  | Systems that monitor or evaluate workers can fall under Annex III. Those duties now apply from 2 December 2027 [34]. Employers must inform workers and their representatives before use [35] | Get a legal classification early. Calibration, logging and human review (4.4, 4.5, 4.10) would support compliance                               |
| ESMA review of AI             | In 2027, ESMA and national regulators will examine how investment firms use AI, including governance, bias and human oversight [36]                                                          | A sales opportunity: buyers will need evidence about their AI. ESO itself will also be examined                                                 |
| EU Retail Investment Strategy | Parliament rejected the main directive on 12 November 2026 and approved the PRIIPs changes [37]                                                                                              | Do not build or sell against the directive. Expect changes to Key Information Documents (4.7)                                                   |

### Corrections needed in current material

These would be easy for a compliance buyer to spot:

1. **CNMV Circular 1/2022 is the wrong reference.** It covered advertising of crypto-assets, not MiFID II or call recording [38], and was repealed by Circular 1/2024 [39]. It appears in the README, compliance onboarding guide, rule files and a unit test.
2. **FCA COBS 16A is about reporting to clients** [40]. Call recording is in SYSC 10A, which requires records to be kept for five years, or up to seven if the FCA asks [41]. The retention DAG already cites SYSC 10A correctly.
3. **The data residency claim is too broad.** `planning/Business.md` says transcripts never reach a third-party cloud, but redacted agent transcripts are sent to the Claude API. State this plainly, or offer a deployment option that keeps processing in the firm's environment.
4. **"While the call is still live" is a goal, not a current capability,** until 4.2 is built.

---

## 7. Suggested sequence

| Phase                 | Work                                                                                         | Move on when                                                               |
| --------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **1. Trustworthy**    | Rule fixes (4.1), corrected references (6), random audit queue (4.4), legal classification   | Appendix sentences pass, and a first miss-rate estimate exists             |
| **2. Live**           | Streaming pipeline with separate channels (4.2), staged detection (4.3)                      | 95th percentile from phrase to alert is under 8 seconds on real-time audio |
| **3. Provable**       | Calibrated thresholds (4.5), tamper-evident log (4.10), silent run and staged rollout (4.12) | The miss-rate limit holds on a later month of calls                        |
| **4. Differentiated** | Ordered checks (4.6), claim checking (4.7), agent prompts (4.8), vulnerability signals (4.9) | Each feature beats the previous version on labelled calls                  |

Trend monitoring (4.11) and reviewer queues (4.13) follow once enough reviewed calls exist.

**The main dependency is labelled data.** Items 4.3, 4.4, 4.5, 4.11 and 4.13 all need calls that people have reviewed, including clean ones. Starting the random audit queue early is the cheapest way to make everything else possible, and it builds the data advantage the business case describes.

**If only one new claim can be made,** we suggest: _"The conduct monitor that tells you its own error rate."_ It depends on 4.4 and 4.5, answers the questions regulators are starting to ask, and is hard to copy without reviewed data.

### Considered and not recommended

- **Voice stress or emotion scoring of agents:** prohibited in the EU, as above.
- **Fully automatic call blocking:** the error rate is unknown, and it removes human oversight.
- **Fine-tuning a large model now:** there is not enough labelled data yet. Revisit after phase 3.
- **Replacing the rules with an LLM:** this would lose the repeatable, explainable part that compliance teams can edit.

---

## 8. Method and limits

- We ran 41 web searches on 2026-12-28 and read the search results and summaries, **not the full papers or legal texts**. Read the primary source before relying on a figure or legal point.
- Vendor and model-publisher claims ([1], [2], [19], [22]) are not independent evidence.
- Effort sizes are judgements from reading the code, not estimates from a plan.
- We found no published study on using LLMs to detect mis-selling in recorded sales calls. That is both a risk (no benchmark to compare with) and an opening to publish one.

---

## Appendix: detection probe

Run with the production rule files and the `en_core_web_sm` model, with the LLM score set to 0 for whole-call scores.

**Reworded violations: 0 of 10 detected**

- You will definitely make money on this one.
- There's no way this goes down, trust me.
- Your money is as safe as in a savings account.
- I promise you'll get at least eight percent.
- Honestly, nobody has ever lost a cent with us.
- If you don't sign before we hang up, I can't help you.
- Le aseguro que no va a perder dinero.
- Esto es dinero seguro, no hay forma de perder.
- We guarantee you'll double your savings.
- This is basically free money every year.

**Compliant sentences: 8 of 8 wrongly flagged**

| Sentence                                                  | Rule   |
| --------------------------------------------------------- | ------ |
| I can't tell you this is zero risk, because it isn't.     | PP-002 |
| No investment offers a guaranteed return.                 | PP-001 |
| Anyone who promises guaranteed returns is misleading you. | PP-001 |
| There is no such thing as a risk free investment.         | PP-002 |
| You don't need to decide today, take your time.           | PT-001 |
| This is not a guaranteed return product.                  | PP-001 |
| Nobody can promise that you cannot lose money.            | PP-003 |
| No existe la rentabilidad garantizada.                    | PP-001 |

**Customer questions: 2 of 2 wrongly flagged as violations**

- So is this a guaranteed return? (PP-001)
- Is it zero risk? (PP-002)

**Whole calls**

| Call                                                                                 | Score | Level    |
| ------------------------------------------------------------------------------------ | ----- | -------- |
| Agent confirms a new address, customer agrees                                        | 48    | Medium   |
| Customer asks "Is this a guaranteed return with zero risk?" and the agent says "No." | 100   | Critical |
| Agent quotes a past return, and only the **customer** mentions both risk warnings    | 24    | Low      |

---

## Sources

**AI and speech**

1. [Voxtral Realtime (arXiv 2602.11298)](https://arxiv.org/abs/2602.11298)
2. [Nemotron 3.5 ASR Streaming model card](https://huggingface.co/nvidia/nemotron-3.5-asr-streaming-0.6b)
3. [Pushing the Limits of On-Device Streaming ASR (arXiv 2604.14493)](https://arxiv.org/html/2604.14493v1)
4. [Streaming Sortformer (arXiv 2507.18446)](https://arxiv.org/pdf/2507.18446)
5. [SetFit: Efficient Few-Shot Learning Without Prompts](https://huggingface.co/blog/setfit) and [paper (arXiv 2209.11055)](https://arxiv.org/pdf/2209.11055)
6. [Claude API: structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
7. [Claude API: citations](https://docs.claude.com/en/docs/build-with-claude/citations)
8. [Study of confidence scale design in LLMs (arXiv 2603.09309)](https://arxiv.org/html/2603.09309v1)
9. [Overconfidence in LLM-as-a-Judge (arXiv 2508.06225)](https://arxiv.org/html/2508.06225v3)
10. [OWASP LLM01: Prompt Injection](https://raw.githubusercontent.com/OWASP/www-project-top-10-for-large-language-model-applications/main/2_0_vulns/LLM01_PromptInjection.md)

**Mathematics and measurement**

11. [PPI++: Efficient Prediction-Powered Inference (arXiv 2311.01453)](https://arxiv.org/abs/2311.01453v2)
12. [The GLIDE library for prediction-powered inference (arXiv 2605.31278)](https://arxiv.org/pdf/2605.31278)
13. [Confidence sequences for sampling without replacement (arXiv 2006.04347)](https://arxiv.org/abs/2006.04347)
14. [Conformal Risk Control (arXiv 2208.02814)](https://arxiv.org/abs/2208.02814)
15. [Anytime-Valid Conformal Risk Control (arXiv 2602.04364)](https://arxiv.org/pdf/2602.04364)
16. [Formal Methods Meet LLMs (arXiv 2605.16198)](https://arxiv.org/pdf/2605.16198)

**Applications and market**

17. [MiniCheck (arXiv 2404.10774)](https://arxiv.org/abs/2404.10774)
18. [Generative AI at Work (NBER 31161)](https://www.nber.org/papers/w31161)
19. [Balto: real-time compliance monitoring software (vendor)](https://www.balto.ai/blog/best-real-time-compliance-monitoring-software-for-contact-centers-2026/)
20. [FCA: firms' treatment of customers in vulnerable circumstances](https://www.fca.org.uk/publications/multi-firm-reviews/firms-treatment-customers-vulnerable-circumstances)
21. [FCA: consumer understanding, good practice and areas for improvement](https://www.fca.org.uk/publications/good-and-poor-practice/consumer-understanding-good-practice-areas-improvement)
22. [Aveni: vulnerability detection (vendor)](https://aveni.ai/resources/ai-vulnerability-detection-in-financial-services/)
23. [RFC 9162: Certificate Transparency 2.0](https://www.rfc-editor.org/rfc/rfc9162.html)
24. [Federal Register: SEC electronic recordkeeping amendments](https://www.govinfo.gov/content/pkg/FR-2022-11-03/html/2022-22670.htm)
25. [ESMA: public statement on AI and investment services](https://www.esma.europa.eu/sites/default/files/2024-05/ESMA35-335435667-5924__Public_Statement_on_AI_and_investment_services.pdf)
26. [Comparison of funnel plots and CUSUM charts (Leiden University)](https://scholarlypublications.universiteitleiden.nl/access/item%3A3728740/view)
27. [Modeling the patient mix for risk-adjusted CUSUM charts](https://pmc.ncbi.nlm.nih.gov/articles/PMC9014690)
28. [The stepped wedge cluster randomised trial (BMJ 2015;350:h391)](https://wrap.warwick.ac.uk/68021/)
29. [Cost-Sensitive Learning to Defer (arXiv 2403.06906)](https://arxiv.org/abs/2403.06906)
30. [Careless Whisper (arXiv 2402.08021)](https://arxiv.org/abs/2402.08021)
31. [Racial disparities in automated speech recognition (PNAS 2020)](https://pmc.ncbi.nlm.nih.gov/articles/PMC7149386)
32. [Why Synthetic Isn't Real Yet (arXiv 2508.18210)](https://arxiv.org/html/2508.18210v2)

**Regulation**

33. [Future of Privacy Forum: emotion recognition in the workplace](https://fpf.org/blog/red-lines-under-eu-ai-act-unpacking-the-prohibition-of-emotion-recognition-in-the-workplace-and-education-institutions/)
34. [Gibson Dunn: AI Act Omnibus and postponed deadlines](https://www.gibsondunn.com/eu-ai-act-omnibus-agreement-postponed-high-risk-deadlines-and-other-key-changes/)
35. [Eversheds Sutherland: high-risk AI in employment](https://www.eversheds-sutherland.com/en/global/insights/eu-ai-act-high-risk-ai-systems-in-employment)
36. [GRC Report: ESMA common supervisory action on AI](https://www.grcreport.com/post/european-securities-regulators-to-examine-ai-use-in-investment-services-in-2027)
37. [Arthur Cox: Parliament rejects directive but approves PRIIPs reforms](https://www.arthurcox.com/insights/eu-retail-investment-strategy-parliament-rejects-directive-but-approves-priips-reforms/)
38. [BOE: CNMV Circular 1/2022](https://boe.es/buscar/act.php?id=BOE-A-2022-666)
39. [BOE: CNMV Circular 1/2024](https://boe.es/boe/dias/2024/12/27/pdfs/BOE-A-2024-27149.pdf)
40. [FCA Handbook: COBS 16A](https://handbook.fca.org.uk/handbook/cobs16a)
41. [FCA Handbook: SYSC 10A](https://handbook.fca.org.uk/handbook/sysc10a)
