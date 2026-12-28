# RBAC Permission Matrix — Ethical Sales Oracle

**Last updated:** 2026-12-28  
**Source of truth:** `api/src/middleware/auth.ts` (`requireAuth`) + `api/src/routes/calls.ts`, `api/src/routes/reviews.ts`  
**Audit tests:** `api/src/routes/rbac.test.ts`

---

## Roles

| Role         | Who                                    | Description                                                               |
| ------------ | -------------------------------------- | ------------------------------------------------------------------------- |
| `supervisor` | Sales team lead, real-time monitor     | Can view all active calls and trigger interventions                       |
| `compliance` | Compliance officer, post-call reviewer | Can view all call data, export regulatory reports and submit call reviews |
| `agent`      | Sales representative on the call       | No access to monitoring API                                               |
| _(none)_     | Unauthenticated                        | No valid bearer token                                                     |

---

## Endpoint Permission Matrix

| Endpoint                             | supervisor                 | compliance | agent    | none     |
| ------------------------------------ | -------------------------- | ---------- | -------- | -------- |
| `GET  /api/calls`                    | ✅ 200                     | ✅ 200     | ❌ 403   | ❌ 401   |
| `GET  /api/calls/:id`                | ✅ 200                     | ✅ 200     | ❌ 403   | ❌ 401   |
| `GET  /api/calls/:id/detail`         | ✅ 200                     | ✅ 200     | ❌ 403   | ❌ 401   |
| `GET  /api/calls/:id/report`         | ❌ 403                     | ✅ 200     | ❌ 403   | ❌ 401   |
| `POST /api/calls/:id/interventions`  | ✅ 201                     | ❌ 403     | ❌ 403   | ❌ 401   |
| `POST /api/calls/:id/false-positive` | ✅ 201                     | ❌ 403     | ❌ 403   | ❌ 401   |
| `GET  /api/reviews/next`             | ❌ 403                     | ✅ 200/204 | ❌ 403   | ❌ 401   |
| `POST /api/reviews/:assignmentId`    | ❌ 403                     | ✅ 201     | ❌ 403   | ❌ 401   |
| `GET  /metrics`                      | Internal                   | Internal   | Internal | Internal |
| `POST /api/test/inject-score`        | ✅ 201 (staging/test only) | ❌ 403     | ❌ 403   | ❌ 401   |

> **Note on `/api/calls/:id/report`:** Supervisors are **explicitly excluded** from report generation. The report endpoint is compliance-only to maintain separation of duties — supervisors can act on calls in real time, but only compliance officers can generate the formal regulatory export.

> **Note on `/api/reviews`:** Call reviews ([ADR-006](../adr/ADR-006-call-reviews-and-miss-rate.md)) are the only thing compliance officers can write. The response deliberately leaves out the score, alerts, rationale and queue, so that ESO's opinion does not influence the verdict. A reviewer can submit only for a call they have claimed.

> **Note on `/metrics`:** The Prometheus scrape endpoint is not protected by the application auth middleware; it must be network-restricted to the internal monitoring subnet in production.

---

## Status Code Semantics

| Code | Meaning                                                                     |
| ---- | --------------------------------------------------------------------------- |
| 200  | Authorised; resource found                                                  |
| 201  | Authorised; resource created (interventions, false-positive flags, reviews) |
| 204  | Authorised; no call is waiting for review                                   |
| 401  | No bearer token / invalid token                                             |
| 403  | Valid token but insufficient role                                           |
| 404  | Authorised but resource not found                                           |
| 409  | Authorised but the call is assigned to another reviewer                     |
| 400  | Authorised but request body invalid (e.g., unknown `action` value)          |

The distinction between 401 and 403 is intentional and follows RFC 7235. Clients must not conflate them — 401 means "authenticate", 403 means "you are authenticated but not permitted".

---

## Role Assignment

Roles are assigned via Auth0 custom claims at token issuance. The claim path is:

```
https://eso.app/role
```

The `requireAuth` middleware reads `req.auth.role` which is populated by the JWT verification middleware from this claim.

---

## Audit Trail

Every intervention is recorded in the `interventions` table with:

- `supervisor_id` (Auth0 `sub` claim)
- `action` (enum: `ALERT_AGENT`, `PAUSE_CALL`, `NOTE`)
- `note` (optional free text, max 500 chars)
- `triggered_at` (server timestamp, not client-supplied)

The table has no UPDATE or DELETE path. This is an immutable append-only log for regulatory purposes.

Call reviews are stored in `call_reviews` with the reviewer's `sub` and a server timestamp. They are also append-only: a correction is a new row. Reporting (dbt) can read verdicts, but not who gave them or their notes.
