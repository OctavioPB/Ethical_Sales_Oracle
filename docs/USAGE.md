# User guide

> Technical reference for [Ethical Sales Oracle](../README.md).

## Why it exists

Firms that sell regulated products must record sales calls and check them for prohibited promises, missing warnings and
pressure tactics. Reviewers can listen to only a sample. ESO is built to score every recorded call, show the exact
phrases behind the score, and measure what it misses. It works after the call ends, not during it.

The rules were written with these obligations in mind. ESO supports compliance work; it does not replace legal advice.

| Regulator    | Instrument                                  | Topic                                |
| ------------ | ------------------------------------------- | ------------------------------------ |
| CNMV (Spain) | Ley 6/2023, Articles 177 and 204 (MiFID II) | Call recording and suitability       |
| FCA (UK)     | SYSC 10A                                    | Recording of telephone conversations |
| FTC (USA)    | FTC Act, Section 5                          | Unfair or deceptive acts             |
| EMA (EU)     | Guidelines on promotional communications    | Promotion of medicines               |

## Roles

| Role         | Who                  | Can do                                                                             |
| ------------ | -------------------- | ---------------------------------------------------------------------------------- |
| `supervisor` | Sales team lead      | See all scored calls, read transcripts, log actions, flag false positives          |
| `compliance` | Compliance officer   | See all scored calls, read transcripts, export a call report, review sampled calls |
| `agent`      | Sales representative | No access to the dashboard                                                         |

Roles are set in Auth0, in the custom claim `https://eso.internal/role`. The exact permissions are in the
[role matrix](security/rbac-matrix.md).

## Demo mode

**Try demo** appears on the login screen of the development server. It signs you in as a supervisor, with nine invented
banking calls: two Critical, two High, three Medium and two Low. Their scores and explanations were written by hand;
they are not detector output.

## Supervisor workflow

1. Open the dashboard. The heatmap shows the scored calls, coloured by risk.
2. Select an orange or red tile to open the call.
3. Read the highlighted phrases and the explanation of the score.
4. Log what you do: **Log agent alert**, **Log pause request** or **Add note**. ESO does not contact the agent or pause the call, so contact the agent yourself.
5. If a rule was wrong, use **Flag as false positive** and name the rule.

Full guide: [Supervisors](onboarding-supervisor.md).

## Compliance workflow

1. Open **Reviews** and judge the calls that ESO picked. The score is hidden so that it does not influence you.
2. Open a call from the dashboard to read its transcript, explanation and log of actions.
3. Select **Export report** to download the call report as JSON.

The **Reports** page is still empty: there is no search or filter for past calls. Full guide:
[Compliance officers](onboarding-compliance.md).

## Airflow DAGs

| DAG                      | Schedule                                   | Purpose                                                                       |
| ------------------------ | ------------------------------------------ | ----------------------------------------------------------------------------- |
| `eso_stt_v1`             | Started by hand or through the Airflow API | Transcribes, redacts and scores one finished call                             |
| `eso_llm_rescore_v1`     | Every 15 minutes                           | Adds the model score to calls scored by rules only                            |
| `eso_data_retention_v1`  | Daily 02:00 UTC                            | Requests audio deletion after 30 days; anonymises transcripts after 7 years   |
| `eso_review_sampling_v1` | Daily 02:30 UTC                            | Picks calls for review ([ADR-006](adr/ADR-006-call-reviews-and-miss-rate.md)) |
| `eso_analytics_v1`       | Daily 03:00 UTC                            | Builds the dbt reports                                                        |

New DAGs start paused. Turn them on in the Airflow interface.

To open the Airflow interface, see [Setup](SETUP.md#4-optional-service-profiles).
