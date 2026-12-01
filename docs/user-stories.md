# CaseFlow user stories

Each story has an ID, a priority (MoSCoW) and Given/When/Then acceptance criteria.

## CR-017: Priority escalation

A case has an `escalation` object (reason, who escalated, when) or `null`. Escalation is independent of `priority` and never changes it. Overdue is computed, never stored.

### US-CR017-01: Escalate a case
As an Agent or Admin, I want to escalate a case with a reason, **so that** urgent cases get attention.
**Priority:** Must
- **AC1** Given I am an agent or admin on a non-escalated, non-closed case, when I enter a reason of 10-500 characters and submit, then the case gets an `escalation` (reason, my user id, the current time) and the Escalated badge appears.
- **AC2** Given a reason under 10 or over 500 characters (or empty), when I submit, then I see a validation message and the case is unchanged.
- **AC3** Given the case is already escalated, when I view it, then Escalate is not offered (the API returns 409 `invalid_state` if forced).
- **AC4** Given a closed case, when I view it, then Escalate is not offered (the API returns 409 `invalid_state`).
- **AC5** Given I escalate a case, when it is saved, then its priority is unchanged.

### US-CR017-02: De-escalate a case
As an Admin, I want to de-escalate a case with a reason, **so that** cases that are no longer urgent lose the flag.
**Priority:** Must
- **AC1** Given I am an admin on an escalated case, when I submit a valid reason, then the case is no longer escalated (`escalation` is `null`).
- **AC2** Given I am an agent, when I view an escalated case, then De-escalate is not shown (the API returns 403 `forbidden`).
- **AC3** Given a missing or too-short reason, when I submit, then I see a validation message and the case is unchanged.
- **AC4** Given a valid de-escalation reason, when the case is saved, then the reason is validated but not stored.
- **AC5** Given a case that is not escalated, when de-escalation is forced through the API, then it returns 409 `invalid_state`.

### US-CR017-03: See the Overdue flag
As an Agent, Admin or Viewer, I want to see Overdue on stale high and urgent cases, **so that** neglected new cases stand out.
**Priority:** Must
- **AC1** Given a high or urgent case in `new` created more than 24 hours ago, when the list or details render, then an Overdue badge shows.
- **AC2** Given a low or medium case, a case not in `new`, or a case created 24 hours ago or less, when it renders, then no Overdue badge shows.
- **AC3** Given any case, when I inspect the API data, then no overdue value is stored or returned.

### US-CR017-04: Escalated badge and filter
As any user, I want to see and filter escalated cases, **so that** I can focus on them.
**Priority:** Must
- **AC1** Given escalated cases, when the list renders, then each shows an Escalated badge.
- **AC2** Given I tick "Escalated only", when the filter applies, then the URL contains `escalated=true`, the page resets to 1, and only escalated cases show; reloading keeps the filter.
- **AC3** Given I untick it, when the filter applies, then `escalated` is removed from the URL.

### US-CR017-05: Escalated cases first
As an Agent, I want escalated cases at the top by default, **so that** I see them first.
**Priority:** Must
- **AC1** Given no explicit `sort`, when the list loads, then escalated cases come before non-escalated cases, each group keeps the existing `-created_at` order, and the grouping holds across pages.
- **AC2** Given an explicit `sort`, when the list loads, then that sort applies unchanged.

### US-CR017-06: Viewer restrictions
As a Viewer, I want to see escalation badges but not actions, **so that** I stay informed without being able to change cases.
**Priority:** Must
- **AC1** Given I am a viewer, when I open the list or a case, then Escalated and Overdue badges are visible.
- **AC2** Given I am a viewer, when I open a case, then no escalation controls are rendered (the API returns 403 `forbidden`).

## CR-017 API

Both escalation endpoints need these headers. They are a mock-only stand-in for authentication.

| Header | Value |
|---|---|
| `x-mock-role` | `viewer`, `agent` or `admin` |
| `x-mock-user` | A seeded user id whose role equals `x-mock-role` (`u-1` admin, `u-2` and `u-3` agents, `u-4` viewer) |

### Case DTO change

```json
"escalation": { "reason": "Customer is blocked", "escalated_by": "u-2", "escalated_at": "2026-11-20T12:00:00.000Z" }
```

`escalation` is always present and is `null` when the case is not escalated. There is no `overdue` field.

### `POST /api/cases/:id/escalation`
Escalate a case. Roles: agent, admin.
- **Request body:** `{ "reason": string }`, 10-500 characters after trimming.
- **Success:** `200` with the full case DTO, `escalation` set to `{ reason, escalated_by, escalated_at }`. `priority` is unchanged.

### `DELETE /api/cases/:id/escalation`
De-escalate a case. Role: admin only.
- **Request body:** `{ "reason": string }`, same rule. It is validated but not stored.
- **Success:** `200` with the full case DTO and `escalation: null`.

### `GET /api/cases?escalated=true`
Returns only escalated cases. Without an explicit `sort`, escalated cases come first and each group keeps the `-created_at` order, before pagination.

### Errors
All errors use `{ "error": { "code", "message", "fields"? } }`.

| Status | Code | When |
|---|---|---|
| 400 | `validation_failed` | Reason missing, under 10 or over 500 characters. Shape: `{ "error": { "code": "validation_failed", "message": "Validation failed", "fields": { "reason": "<message>" } } }` |
| 403 | `forbidden` | `x-mock-role` missing or invalid; `x-mock-user` missing or unknown; role and user do not match; a viewer on POST; a non-admin on DELETE |
| 404 | `not_found` | Unknown case id |
| 409 | `invalid_state` | POST on a closed case; POST on an already escalated case; DELETE on a case that is not escalated |
| 500 | `internal_error` | Existing `x-mock-fail` injection |

### Check order
Both endpoints check in this order and stop at the first failure: identity and role (403), then case lookup (404), then body validation (400), then state (409). For example, an invalid reason on a closed case returns 400, not 409.

## Product questions and assumptions

1. **Is the de-escalation reason also 10-500 characters?** Assumed yes, the same rule as escalation.
2. **Does escalating change `priority`?** Assumed no. Escalation is independent of priority.
3. **Do we record who escalated and when?** Yes. The current `escalation` stores the reason, the user id and the time. Assumed there is no history or audit log, so de-escalating clears it.
4. **Can closed cases be escalated?** Assumed no (409 `invalid_state`). Every other status can be.
5. **Can an admin de-escalate a closed escalated case?** Assumed yes, so a case cannot get stuck.
6. **Does escalated-first apply when an explicit sort is chosen?** Assumed no, only to the default sort. (Confirmed by the product owner.)
7. **How is Overdue measured?** Assumed from `created_at` to now, strictly more than 24 hours, with no business hours. `created_at` stands in for "entered new" because no status can transition back to `new`.
8. **How is the escalating user identified?** Assumed the mock reads `x-mock-user` and requires it to match `x-mock-role`. A real backend would use the authenticated user.
