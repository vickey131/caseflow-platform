# CR-031 — Case Assignment and Activity History

## 1. Overview

CR-031 adds clear case ownership and a trustworthy record of case changes. Agents can manage only their own assignment, admins can manage assignments for any eligible user, and viewers can see ownership without changing it. Case details will show a paginated, read-only activity timeline written by the API.

The expected outcome is a consistent mock API contract, role enforcement at the API boundary, URL-shareable assignee filtering, and accessible assignment and activity interfaces. This document is the Day 15 implementation reference; it does not implement the change.

## 2. Existing Implementation Assessment

The following describes the repository before CR-031. Planned changes are called out separately.

| Area | Existing implementation | CR-031 change |
|---|---|---|
| Application architecture | React 19 and TypeScript SPA built with Vite. React Router owns `/cases`, `/cases/new`, and `/cases/:id`; MSW supplies the mock API in browser and Node tests. | Keep the SPA and existing routes; extend the case feature and its mock handlers. |
| Case domain model | `src/features/cases/model/case.ts` defines and validates `CaseDto`, including nullable `assignee_id`, and maps it to `Case.assigneeId`. No activity model exists. | Preserve the assignment field; add activity DTO/type/schema and mapping. |
| Mock API | `src/features/cases/api/handlers.ts` has `GET /api/cases`, `GET /api/cases/:id`, `POST /api/cases`, `PATCH /api/cases/:id`, escalation `POST`/`DELETE`, `GET /api/users`, `GET /api/customers`, and `POST /api/test/reset`. List filtering includes status, priority, search, escalation, sorting, and paging. The case seed includes assigned and unassigned cases. | Add assignment and activity endpoints, assignee filtering, and server-side activity capture. Reset must reset activity as well as cases. |
| Users, roles, permissions | The mock seeds admin `u-1`, agents `u-2` and `u-3`, and viewer `u-4`. `src/features/cases/model/permissions.ts` handles current view/create/edit/status/escalation UI permissions, but not assignment. | Extend assignment permissions and enforce them in the mock API, independent of UI visibility. |
| Identity handling | `src/App.tsx` stores only the selected role. Escalation requests in `src/features/cases/components/CaseDetails.tsx` map roles to fixed IDs and send `x-mock-role` and `x-mock-user`. The mock validates that those values identify a seeded user with a matching role. Other existing write requests do not consistently send actor identity. | Adopt the CR-031 `x-user-id` contract for activity-producing actions, subject to the identity questions in Section 6. |
| Case list | `src/features/cases/components/CaseList.tsx` renders status, priority, escalation/overdue badges, and updated time. Filters and sorting use `useSearchParams`; changing a filter resets the page. There is no assignee column or filter. | Display the assignee and add URL-backed “Assigned to” options for “Unassigned” and “Me.” |
| Case details | `src/features/cases/components/CaseDetails.tsx` shows the assignee ID or “Unassigned,” supports edit/status/escalation flows, and hides some controls according to role. No assignment controls or activity timeline exist. | Add role-appropriate assignment controls and a read-only activity list with paging. |
| Routing and URL state | `src/app/router.tsx` has list, create, and detail routes. The list stores its filters, sort, and page in the URL. | No new route is needed. Extend list URL state for the assignee filter. |
| React Query | `src/main.tsx` creates a `QueryClient` and wraps the router in `QueryClientProvider`. `CaseDetails.tsx` uses `useMutation` for status changes, but list/detail reads are local `fetch` plus component state. There are no cases hooks or established query keys. | Add query hooks and a key convention for cases, users, and activity; connect affected reads and mutations so cache updates/refetches are effective. |
| Tests | Vitest covers model logic, MSW handlers, and component behavior. Playwright and Cypress suites exist; Playwright includes workflow and accessibility coverage. See `src/features/cases/model/*.test.ts`, `src/features/cases/api/handlers.test.ts`, `src/features/cases/components/*.test.tsx`, `tests/`, and `cypress/`. | Add tests at the appropriate layers for each CR-031 rule and relevant keyboard/accessibility behavior. |

**Documentation note:** `docs/adr/0002-state-management.md` describes an earlier state-management decision and says TanStack Query was not adopted. The running app now has the provider and a mutation hook, but still lacks query keys and query-based reads. Use repository code as the current behavior and avoid treating the older ADR as evidence of implemented caching.

## 3. Acceptance Criteria

Each item below corresponds to the same numbered requirement in CR-031.

### Requirement 1 — One eligible assignee

- **Given** a case and a target user, **when** an admin assigns the case to an agent or admin, **then** the case has exactly that one `assignee_id`.
- **Given** a viewer or unknown user as the target, **when** an assignment is submitted, **then** the request fails with `400 validation_failed` and the case remains unchanged.

### Requirement 2 — Agent self-assignment and self-unassignment

- **Given** an unassigned, open case and an agent, **when** the agent selects “Assign to me,” **then** the agent’s user ID is assigned.
- **Given** an open case assigned to the acting agent, **when** that agent unassigns it, **then** `assignee_id` becomes `null`.
- **Given** a case assigned to another user, **when** an agent tries to assign it to themselves, assign it to someone else, or unassign/reassign it, **then** the request is denied and the case is unchanged.

### Requirement 3 — Admin assignment

- **Given** an open case, **when** an admin assigns it to any agent/admin, changes its assignee, or unassigns it, **then** the requested assignment is saved.

### Requirement 4 — Viewer access

- **Given** a viewer, **when** they view the list or details, **then** they can see the assignee and no assignment controls are rendered.
- **Given** a viewer, **when** they directly call the assignment endpoint, **then** the API denies the operation and does not change the case.

### Requirement 5 — Closed-case restriction

- **Given** a closed case, **when** any user requests assignment, reassignment, or unassignment, **then** the API returns `409 invalid_state` and the case remains unchanged.

### Requirement 6 — New cases move to in progress when assigned

- **Given** a `new` case, **when** a valid assignment succeeds, **then** the returned case has status `in_progress`.

### Requirement 7 — Assignee display and filter

- **Given** a case in the list, **when** the list is rendered, **then** its assignee is shown, or “Unassigned” if it has no assignee.
- **Given** a user on the case list, **when** they choose “Unassigned” or “Me” in “Assigned to,” **then** the selection is represented in the URL, the request returns matching cases, and the page resets to 1.
- **Given** an assignee filter in the URL, **when** the list is reloaded, **then** the filter remains selected and applied.

### Requirement 8 — Activity timeline on case details

- **Given** a case with activity, **when** a user opens its details, **then** a timeline shows entries newest first with actor, action, and relative time.
- **Given** a timeline time entry, **when** a user hovers over or keyboard-focuses it, **then** the corresponding absolute timestamp is available.

### Requirement 9 — Recorded activity types and values

- **Given** a successful API operation, **when** a case is created, its status or priority changes, it is assigned/unassigned/reassigned, or it is escalated/de-escalated, **then** the API records the corresponding activity with actor and the applicable type: `created`, `status_changed`, `priority_changed`, `assigned`, `unassigned`, `reassigned`, `escalated`, or `de_escalated`.
- **Given** a status, priority, or assignment change, **then** the activity includes the before/after values (`from` and `to`); **given** escalation or de-escalation, **then** it includes the reason.

### Requirement 10 — API-written, read-only activity

- **Given** a client, **when** it requests a case’s activity, **then** the API returns activity through the read endpoint.
- **Given** any client, **when** it attempts to write activity directly, **then** no client-write operation is available; activity is created only by the API while handling the relevant case operation.

### Requirement 11 — Activity page size and “Show more”

- **Given** a case with more than 20 activity entries, **when** its timeline first loads, **then** only the latest 20 are shown.
- **Given** older entries are available, **when** the user activates “Show more,” **then** the next older page is appended without duplicates and the next cursor is used; when no older entries remain, the control is absent or disabled.

### Requirement 12 — Automated coverage

- **Given** CR-031 is implemented, **when** automated tests run, **then** every rule in requirements 1–11 and requirement 13 has at least one test at a suitable unit, integration, component, or E2E level, including both applicable allowed and denied role scenarios.

### Requirement 13 — Keyboard and accessible semantics

- **Given** a keyboard user, **when** they navigate assignment controls, **then** the assignee control has an accessible label and its outcome is announced.
- **Given** a user relying on assistive technology, **when** they navigate the timeline, **then** entries are exposed as a semantic list and the absolute time is available without relying on pointer hover.

## 4. Implementation Breakdown

Hour 2 is limited to backend/domain architecture, MSW behavior, and backend-focused tests (tasks 1–3 below). Tasks 4–9 are later implementation work and are explicitly deferred from Hour 2.

| Task | Description | Relevant files/modules | Dependencies | Estimate |
|---|---|---|---|---:|
| 1. Domain, identity, and permissions | Add activity schemas/types and mapping; define assignment authorization; resolve actors by `x-user-id` with strict temporary legacy-header compatibility. | `src/features/cases/model/activity.ts` (new), `src/features/cases/model/permissions.ts`, `src/features/cases/model/permissions.test.ts`, `src/App.tsx` | None; identity contract is defined in Section 5. | 1–1.5 h |
| 2. Assignment API and assignee filtering | Implement and test `PUT /api/cases/:id/assignee`, target validation, role/ownership checks, closed-state rejection, automatic `new` to `in_progress`, and the `assignee=unassigned|me` list filter. | `src/features/cases/api/handlers.ts`, `src/features/cases/api/handlers.test.ts`, `src/features/cases/model/permissions.test.ts` | Task 1 | 1.5–2 h |
| 3. Activity capture and read API | Record events in relevant mock handlers; implement `GET /api/cases/:id/activity`; add cursor paging and reset activity with cases. | `src/features/cases/api/handlers.ts`, `src/features/cases/api/handlers.test.ts`, `src/features/cases/model/activity.ts` | Tasks 1–2 | 2–3 h |
| 4. React Query integration (deferred) | Establish query keys and hooks; connect list/detail/user/activity reads and assignment mutations to cache updates or invalidation. | `src/features/cases/hooks/`, `src/features/cases/components/CaseList.tsx`, `src/features/cases/components/CaseDetails.tsx`, `src/main.tsx` | Tasks 2–3 API contracts | 1.5–2.5 h |
| 5. List ownership UX (deferred) | Add assignee display, “Assigned to” URL filter, and matching API query behavior. | `src/features/cases/components/CaseList.tsx`, `src/features/cases/components/CaseList.css`, list component tests | Tasks 1–2 | 1.5–2 h |
| 6. Detail assignment controls (deferred) | Add “Assign to me”/self-unassign for eligible agents and assign/reassign/unassign controls for admins; hide controls for viewers and closed cases. | `src/features/cases/components/CaseDetails.tsx`, `src/features/cases/components/CaseDetails.css`, `src/features/cases/model/permissions.ts`, detail component tests | Tasks 1–2 and 4 | 1.5–2 h |
| 7. Activity timeline UI (deferred) | Render timeline as a semantic list, format actors/actions/times, and load additional pages through “Show more.” | `src/features/cases/components/CaseDetails.tsx`, `src/features/cases/components/CaseDetails.css`, activity hook, detail component tests | Tasks 3–4 | 1.5–2 h |
| 8. Test coverage and end-to-end flows (deferred) | Complete component tests and cover assignment, filter URL, timeline paging, and accessibility in Playwright. | Existing `src/features/cases/**/*.test.ts*`, `tests/caseflow-workflows.spec.ts`, `tests/caseflow-a11y.spec.ts` | Tasks 1–7; can be written alongside implementation | 2.5–3.5 h |
| 9. Final validation (deferred) | Run relevant tests, build/typecheck, and lint; resolve regressions from CR-031 changes. | Package scripts in `package.json`; relevant files above | Tasks 1–8 | 1–1.5 h |

**Estimated total: 14–20 hours** for the full CR-031 implementation and verification. Hour 2 covers tasks 1–3 only; the remaining tasks are deferred. Day 15 capacity should be tracked separately from this implementation estimate.

## 5. Technical Approach

### Domain models and types

Keep the existing `CaseDto.assignee_id: string | null` and `Case.assigneeId`; do not duplicate assignment state elsewhere. Add a focused activity model, preferably `src/features/cases/model/activity.ts`, with a discriminated event union and validated DTO schema.

Every event has `id: string`, `case_id: string`, `actor_id: string`, `type`, and `created_at: string`. `created_at` is an RFC 3339/ISO timestamp in UTC, serialized consistently with `Date.toISOString()`. Event-specific fields are:

| Event type | `from` / `to` / `reason` |
|---|---|
| `created` | No event-specific fields |
| `status_changed` | `from` and `to` are case status values |
| `priority_changed` | `from` and `to` are priority values |
| `assigned` | `from: null`, `to: string` assignee ID |
| `unassigned` | `from: string` assignee ID, `to: null` |
| `reassigned` | `from` and `to` are assignee IDs |
| `escalated`, `de_escalated` | `reason: string` |

Omit fields that do not apply to a particular event type. Map timestamps to `Date` in the UI-facing model, consistent with `mapCaseDto`; keep API timestamps as strings. Seeded cases start with empty activity history: do not invent historical events or actors.

### Assignment API, validation, and identity

Implement `PUT /api/cases/:id/assignee`:

```http
PUT /api/cases/:id/assignee
Content-Type: application/json
x-user-id: <acting-user-id>
```

Assign or reassign:

```json
{
  "assignee_id": "u-2"
}
```

Unassign:

```json
{
  "assignee_id": null
}
```

Success is HTTP 200 with the complete updated case DTO, including `assignee_id` and all existing case fields. Assigning a `new` case also changes its status to `in_progress` in that response.

Use the existing `{ "error": { "code", "message", "fields"? } }` error envelope. Resolve and authorize actor → look up case → validate request and target → check closed state → apply changes. Thus an invalid target returns `400 validation_failed` before closed-state validation; a valid target on a closed case returns `409 invalid_state`. Other expected errors are `403 forbidden` for a disallowed actor or ownership action, and `404 not_found` for an unknown case. A viewer actor is forbidden; a viewer or unknown target is invalid input. A successful no-op assignment returns the current case without creating an assignment event, but a closed case still returns `409`.

`x-user-id` is authoritative for CR-031. Resolve it against the seeded users and derive the actor role from the resolved record; never trust a client-supplied role when `x-user-id` is present. Missing or unknown identities must not fall back to another user.

Existing escalation requests use `x-mock-role` and `x-mock-user`; keep them working temporarily during migration. If only legacy headers are sent, require both and validate that the user exists and has exactly the supplied seeded role. If `x-user-id` is also present, require any supplied legacy values to identify that same user and role. Reject partial, unknown, mismatched, or contradictory identity information. `AppContext` can expose the existing fixed default user ID for its selected role; this does not add a user selector.

Assignment authorization: admins may assign, reassign, or unassign open cases to an agent or admin. Agents may assign an unassigned case to themselves and unassign their own assignment, but cannot change another user’s assignment or choose a different target. Viewers cannot assign. Enforce these rules in the API handler as well as in the permission helper; UI permission checks are not the authority.

For case-list filtering, support `assignee=unassigned` and `assignee=me`. Resolve `me` from the authenticated actor’s `x-user-id`; require a valid identity for that filter. Do not hard-code an agent ID.

### Handler identity requirements

| Handler | Identity requirement |
|---|---|
| `GET /api/cases` | No identity for ordinary filters; require a resolved identity for `assignee=me`. |
| `GET /api/cases/:id` | No identity; preserve current read behavior. |
| `POST /api/cases` | Require identity to attribute the `created` event. |
| `PATCH /api/cases/:id` | Require identity for activity attribution, including status/priority changes. |
| `PUT /api/cases/:id/assignee` | Require identity for authorization and event attribution. |
| `POST /api/cases/:id/escalation` | Require identity for authorization and event attribution; accept validated legacy headers during migration. |
| `DELETE /api/cases/:id/escalation` | Require identity for authorization and event attribution; accept validated legacy headers during migration. |
| `GET /api/cases/:id/activity` | No identity; read-only activity access. |
| `GET /api/users`, `GET /api/customers` | No identity. |
| `POST /api/test/reset` | No identity; retain test utility behavior. |

### Activity events and history API

Maintain activity as API-owned in-memory state in the MSW mock. Append events while handling case creation, status/priority changes in `PATCH`, assignment, escalation, and de-escalation. A single successful operation that changes multiple tracked fields creates one event per changed field. Apply case state and activity entries together; failed operations must leave both unchanged. Escalation/de-escalation events retain their validated reason. No client-write activity endpoint is provided.

Implement:

```http
GET /api/cases/:id/activity?limit=20&before=<activity-id>
```

`limit` defaults to 20 and must be a positive integer no greater than 100. Invalid limits return `400 validation_failed` with a `limit` field error. Activity IDs are sequential strings such as `act-00000001`, unique within the current activity state. Reset may restart the sequence because it also clears all activity.

Example response:

```json
{
  "items": [
    {
      "id": "act-00000042",
      "case_id": "case-001",
      "actor_id": "u-1",
      "type": "assigned",
      "from": null,
      "to": "u-2",
      "created_at": "2026-12-17T10:13:00.000Z"
    }
  ],
  "next_before": null
}
```

This is an example only; actual event fields depend on the event type and follow the discriminated activity model above. Successful responses use HTTP 200. Unknown cases return `404 not_found`. A `before` cursor must identify an event belonging to the requested case; malformed, unknown, or other-case cursors return `400 validation_failed` with a `before` field error.

Sort events newest first by `created_at`; order equal timestamps by activity ID descending. The `before` cursor references an event ID belonging to the requested case, and the cursor event itself is excluded from the next page. Set `next_before` to the ID of the oldest event in the current page only when older events remain; otherwise set it to `null`. Use stable ordering and exclusive cursor semantics so pagination does not produce duplicate or skipped events between pages.

Seeded cases start with empty activity history. Do not invent historical events or actors. Record `created` only for cases created after this feature is enabled. Reset cases, activity, and the activity ID sequence together. All writes that produce events require the resolved actor identity described above.

### React Query hooks, keys, and cache behavior

**Deferred from Hour 2.** The provider in `src/main.tsx` is already available. Later work can add focused hooks under `src/features/cases/hooks/` and establish predictable keys for case lists, case details, users, and per-case activity (for example, `['cases', filters]`, `['case', id]`, `['users']`, and `['case', id, 'activity']`). These are proposed conventions, not existing keys.

List/detail reads currently bypass the Query cache, so invalidating keys alone will not refresh those screens. In later work, move affected reads to query hooks or explicitly refetch. After assignment, update or refetch the detail from the server response, invalidate the case-list queries (assignment and status may both change), and refresh activity. Use paged/infinite-query behavior for activity; avoid optimistic assignment because the server applies the permission rules and possible status transition.

### List and detail UI

**Deferred from Hour 2.** In `src/features/cases/components/CaseList.tsx`, add an assignee column using user names rather than exposing IDs as the primary label; reuse `GET /api/users` unless a better existing shared user model is added. Add an accessible “Assigned to” filter with “Unassigned” and “Me,” preserve unrelated search parameters, and reset `page=1` when it changes. The backend query contract is `assignee=unassigned|me`, with “Me” resolved from the authenticated actor’s `x-user-id`.

In later UI work, `src/features/cases/components/CaseDetails.tsx` should always show the assignee to viewers and other roles. Let an agent assign an unassigned case to themselves and unassign only their own case. Let an admin assign to any agent/admin, reassign, or unassign. Hide all assignment controls for viewers and closed cases. Use a labelled control and an accessible live announcement for a successful change or failure.

Add the timeline in later UI work using `<ol>`/`<li>` or another semantic list structure, newest first. Render a user-friendly actor name and action summary; provide relative time plus an absolute timestamp available on hover and keyboard focus. Add “Show more” only when the activity response indicates another page. Formatting details should reflect the activity event schema.

### Automated testing

- **Hour 2 unit tests:** Extend `src/features/cases/model/permissions.test.ts` with actor role, ownership, target role, and case-state combinations. Add activity DTO/schema and mapping tests in `src/features/cases/model/activity.test.ts`.
- **Hour 2 API integration tests:** Extend `src/features/cases/api/handlers.test.ts` for assignment success/failure, admin and agent rules, viewer/unknown targets, closed cases, auto-transition, actor validation and legacy-header compatibility, assignee filtering, activity event fields/attribution, pagination boundaries/order/cursor behavior, failed-operation atomicity, and reset isolation.
- **Regression coverage:** Retain existing case CRUD and escalation tests; update escalation request helpers to cover both `x-user-id` and validated legacy headers. Verify missing/unknown IDs, partial legacy pairs, mismatched roles, and contradictory headers are rejected without state changes.
- **Deferred:** Component tests, Playwright/Cypress E2E tests, and keyboard/accessibility tests are outside Hour 2. Add them with the corresponding UI work.

## 6. Risks, Assumptions and Open Questions

### Risks

| Risk | Why it matters | Recommendation |
|---|---|---|
| Identity migration | Existing escalation requests use the legacy header pair while CR-031 uses `x-user-id`. | Keep strict legacy validation temporarily; reject partial or contradictory identities and test both paths. |
| Existing writes omit actor identity | Case creation and general `PATCH` currently omit actor headers, but tracked activity requires an actor. | Require resolved identity for activity-producing writes; update callers when UI work is authorized. |
| Actor-less existing callers | Current create and case-update UI requests do not send identity; requiring it before those callers are migrated will cause their writes to be rejected. | Treat identity propagation to existing write callers as a required follow-up before enabling the actor-required API behavior beyond backend tests; never attribute an actor-less request to a fallback user. |
| In-memory activity lifecycle | MSW activity disappears on reload and could leak between tests unless reset. | Clear cases/activity state and restart the sequential event ID in `POST /api/test/reset`. |
| Multiple changes per request | A `PATCH` may change status and priority together; assigning a new case also changes status. | Record one event per changed tracked field and apply the case update and entries together. |
| Cursor correctness | Equal timestamps and cursor handling can cause duplicate or skipped entries. | Sort by timestamp descending then event ID descending; use case-scoped exclusive cursors and test consecutive pages. |
| Cache invalidation without cached reads | Current list/detail reads are not React Query queries. Invalidating keys alone has no effect. | Address in deferred React Query work, not Hour 2. |
| Existing docs/tests are not fully synchronized | `docs/adr/0002-state-management.md` and `docs/test-strategy.md` describe earlier state/testing status than the current code. | Follow existing code and test files as the implementation baseline; update other docs only if separately authorized. |

### Finalized decisions and remaining planning risk

| Topic | Status |
|---|---|
| Acting viewer versus viewer target | Final: a viewer actor receives `403 forbidden`; a viewer/unknown target receives `400 validation_failed`. |
| Assignment error precedence | Final: resolve/authorize actor → look up case → validate request and target → check closed state → apply changes. Invalid target is `400` before closed-state validation; valid target on a closed case is `409`. |
| Identity headers | Final: `x-user-id` is authoritative and role is derived from the seeded user. Temporarily accept legacy headers only when strictly validated; reject partial, unknown, mismatched, or contradictory identity. |
| Default acting user | The existing role switcher continues to map each role to its current fixed default user ID; no user selector is part of Hour 2. |
| Activity schema | Final: use a discriminated union with event-specific typed `from`, `to`, or `reason` fields as specified in Section 5. |
| Seeded case history | Final: seeded cases begin with empty activity history; do not invent historical events or actors. |
| Activity IDs and cursor semantics | Final: use sequential IDs such as `act-00000001`, unique within activity state. Cursor is a case-scoped event ID and exclusive; order by timestamp descending, then ID descending. |
| Reset and persistence | Final for the MSW mock: reset cases and activity together and restart the sequence. Activity remains in-memory, consistent with current mock state. |
| Assignee filter | Final: use `assignee=unassigned` and `assignee=me`; resolve `me` from the authenticated actor’s `x-user-id`. |
| Day 15 capacity | Remaining scheduling risk: full CR-031 estimates cover 14–20 hours, while Hour 2 covers backend/domain tasks 1–3 only. Confirm available time separately; do not reduce required backend test coverage silently. |

## 7. Implementation Sequence

1. **Add domain and permission rules:** define the activity event union/schema/mapper and assignment authorization rules; add focused unit tests. Depends on no other implementation work.
2. **Add shared identity resolution:** resolve `x-user-id` from seeded users and derive role; preserve strictly validated legacy-header support and reject contradictions. Update handler tests for missing, unknown, partial, mismatched, and contradictory identities.
3. **Implement and test assignment/list API behavior:** add `PUT /api/cases/:id/assignee`, apply the finalized error precedence and role/ownership/target/state rules, implement the `new` → `in_progress` transition, and add `assignee=unassigned|me` filtering.
4. **Record activity in successful write handlers:** instrument create, case patch, assignment, escalation, and de-escalation. Require actor identity, record one event per tracked change, and ensure failures do not mutate cases or activity.
5. **Implement and test activity paging/reset:** add `GET /api/cases/:id/activity`, sequential activity IDs, stable timestamp/ID ordering, exclusive case-scoped cursors, invalid-cursor errors, and reset isolation. Test adjacent pages for no duplicates or skipped events.
6. **Complete Hour 2 verification:** run focused model/API tests, then typecheck and relevant lint checks. No UI, React Query, E2E, or accessibility implementation is included in Hour 2.
7. **Deferred follow-up:** after Hour 2 authorization, implement React Query integration, list/detail UI, component tests, E2E flows, and accessibility coverage against the established backend contracts.

The Hour 2 dependency chain is **domain/identity → API authorization and event capture → activity paging/reset → backend verification**. React Query and all UI-related work follow later.
