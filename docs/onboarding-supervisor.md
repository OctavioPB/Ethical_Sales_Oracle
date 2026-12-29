# Supervisor Onboarding Guide — Ethical Sales Oracle

**Role:** Sales team supervisor · Call monitor  
**Access level:** Can view all active calls and intervene; cannot export regulatory reports

---

## What ESO does for you

ESO scores each sales call shortly after it ends. If the agent used a prohibited phrase or pressure tactic, or left out a required disclaimer, the call gets a higher score and you see an alert. You can then:

> **Scoring during the call is planned, not available yet.** Do not rely on ESO to stop a sale while the customer is on the line.

- **Watch** the risk heatmap to see which calls need attention first
- **Drill in** to see the exact transcript fragment that triggered the alert
- **Record** what you did or want done, in a log that compliance can see

---

## Logging in

1. Open `https://eso.your-domain.com` in your browser
2. Click **Log in** — you will be redirected to the company identity provider
3. Use your standard corporate credentials (same as email / Teams)
4. After sign-in you land on the **Dashboard**

If you see a blank screen or "Insufficient role" message, contact IT to confirm your Auth0 role is set to `supervisor`.

---

## The Dashboard

The main view is a **risk heatmap** — one tile per recent call. Colour indicates current risk level:

| Colour   | Score  | What it means                |
| -------- | ------ | ---------------------------- |
| Green    | 0–30   | No action needed             |
| Orange   | 31–60  | Review the call when you can |
| Red      | 61–85  | You receive an alert         |
| Dark red | 86–100 | Look at this call first      |

The **Alert Feed** on the right shows the most recent risky phrases found in any call, whatever its score, newest at the top.

The status bar at the top shows whether your real-time connection is active (green dot) or whether the dashboard has lost it (amber dot). Without the connection, scores refresh every 30 seconds by default and new alerts do not arrive.

Under **Settings** you can sort the calls, hide low-risk ones, fade calls below a score, hide less certain alerts, turn on a sound and change the refresh interval. These choices apply only to your browser. The dashboard says how many calls or alerts your settings hide.

---

## Viewing a call in detail

Click any tile on the heatmap to open the **Call Detail** view.

You will see:

- **Hero bar** — call ID, agent name, current risk score and badge
- **Transcript pane** — full diarized conversation; agent utterances on the left, customer on the right
- **Highlighted phrases** — flagged utterances have a coloured left border and bolded trigger words; risk category chips appear below each flagged bubble
- **Rationale panel** — the LLM's explanation of why the call received this score, plus the model and prompt version used
- **Interventions** — a log of all supervisor actions taken on this call

---

## Recording an intervention

From the Call Detail view, use the **Intervention** buttons in the right sidebar:

| Button                | What happens                                                            |
| --------------------- | ----------------------------------------------------------------------- |
| **Log agent alert**   | Records that the agent should be alerted. **The agent is not notified** |
| **Log pause request** | Records a request to pause. **The call is not paused**                  |
| **Add note**          | Adds a free-text annotation to the call record (visible to compliance)  |

**Contact the agent yourself**: ESO is not connected to the phone system.

All interventions are **permanent** and immediately visible to the compliance team. There is no undo.

After submitting, the intervention appears instantly in the log at the bottom of the sidebar.

---

## Flagging a false positive

If the system flagged a call that you believe was scored incorrectly, click **Flag as false positive** at the bottom of the Call Detail sidebar.

Select every rule that was wrong. The matched phrase is shown under each one. If you cannot tell, choose **Not sure which rule**; naming the rule is what lets compliance measure how accurate each rule is.

Optionally add a brief reason (e.g. "the phrase 'guaranteed appointment' is not a prohibited promise"). This feeds into the NLP team's weekly rule-review backlog. It does not affect the call's current score.

---

## What you cannot do (by design)

- Export regulatory PDF reports — that is the compliance officer's role
- Delete or edit intervention records — the audit trail is immutable

ESO does not limit calls by desk: you can see the calls of every desk. Open only the ones you are responsible for.

---

## Troubleshooting

| Problem                                                            | Solution                                                                                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Dashboard shows "Disconnected"                                     | Check your network; scores still refresh at your chosen interval, but new alerts do not arrive. Refresh if it stays amber for > 2 minutes. |
| A call is visible on the heatmap but detail shows "Call not found" | The call may have ended before detail loaded. Refresh the page.                                                                            |
| Intervention button is greyed out                                  | Confirm your role is `supervisor`. If correct, the call may have ended.                                                                    |
| You receive a PagerDuty alert but the dashboard looks normal       | The pipeline may be recovering. Check with the on-call engineer.                                                                           |

---

## Getting help

- **Internal helpdesk:** #eso-support Slack channel
- **Urgent production issues:** PagerDuty on-call rotation (see the runbook at [incident response](runbook/incident-response.md))
