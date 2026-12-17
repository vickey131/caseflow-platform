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

Estimates cover implementation and verification, not the Hour 1 planning work.

| Task | Description | Relevant files/modules | Dependencies | Estimate |
|---|---|---|---|---:|
| 1. Domain, identity, and permissions | Add activity schemas/types and mapping; define assignment authorization rules; extend app identity context for the selected user ID. | `src/features/cases/model/case.ts`, `src/features/cases/model/permissions.ts`, `src/App.tsx` | None; identity-header decision should be resolved early. | 1–1.5 h |
| 2. Assignment endpoint | Implement and test `PUT /api/cases/:id/assignee`, target validation, role/ownership checks, closed-state rejection, and automatic `new` to `in_progress`. | `src/features/cases/api/handlers.ts`, `src/features/cases/api/handlers.test.ts`, `src/features/cases/model/permissions.test.ts` | Task 1 | 1.5–2 h |
| 3. Activity capture and read API | Record activity in relevant mock handlers; implement `GET /api/cases/:id/activity`; add stable paging and reset activity in test reset. | `src/features/cases/api/handlers.ts`, `src/features/cases/api/handlers.test.ts`, activity model in `src/features/cases/model/case.ts` or a focused activity model module | Task 1 and identity/event-schema decisions | 2–3 h |
| 4. React Query integration | Establish query keys and hooks; connect list/detail/user/activity reads and assignment mutations to cache updates or invalidation. | `src/features/cases/hooks/`, `src/features/cases/components/CaseList.tsx`, `src/features/cases/components/CaseDetails.tsx`, `src/main.tsx` | Tasks 2–3 API contracts | 1.5–2.5 h |
| 5. List ownership UX | Add assignee display, “Assigned to” URL filter, and matching API query behavior. | `src/features/cases/components/CaseList.tsx`, `src/features/cases/components/CaseList.css`, list component tests, `src/features/cases/api/handlers.ts` | Tasks 1–2 and user-resolution approach | 1.5–2 h |
| 6. Detail assignment controls | Add “Assign to me”/self-unassign for eligible agents and assign/reassign/unassign controls for admins; hide controls for viewers and closed cases. | `src/features/cases/components/CaseDetails.tsx`, `src/features/cases/components/CaseDetails.css`, `src/features/cases/model/permissions.ts`, detail component tests | Tasks 1–2 and 4 | 1.5–2 h |
| 7. Activity timeline UI | Render timeline as a semantic list, format actors/actions/times, and load additional pages through “Show more.” | `src/features/cases/components/CaseDetails.tsx`, `src/features/cases/components/CaseDetails.css`, activity hook, detail component tests | Tasks 3–4 and actor-name resolution | 1.5–2 h |
| 8. Test coverage and end-to-end flows | Complete model/API/component tests and cover assignment, filter URL, timeline paging, and accessibility in Playwright. | Existing `src/features/cases/**/*.test.ts*`, `tests/caseflow-workflows.spec.ts`, `tests/caseflow-a11y.spec.ts` | Tasks 1–7; can be written alongside implementation | 2.5–3.5 h |
| 9. Final validation | Run relevant tests, build/typecheck, and lint; resolve regressions from CR-031 changes. | Package scripts in `package.json`; relevant files above | Tasks 1–8 | 1–1.5 h |

**Estimated total: 14–20 hours.** This is the sum of the task ranges above; Day 15 capacity is an open scheduling question in Section 6.

## 5. Technical Approach

### Domain models and types

Keep the existing `CaseDto.assignee_id: string | null` and `Case.assigneeId`; do not duplicate assignment state elsewhere. Add a validated activity DTO for `id`, `case_id`, `actor_id`, event `type`, nullable/event-dependent `from`, `to`, `reason`, and `created_at`, following the API example and event union in CR-031. Map timestamps to `Date` if the UI model uses dates, consistent with `mapCaseDto`. Final nullability and before/after value types require resolution before coding.

### Assignment API, validation, and identity

Implement `PUT /api/cases/:id/assignee` with body `{ "assignee_id": "<user-id>" }` or `{ "assignee_id": null }`; return the complete updated case DTO on success. Implement the contract’s `400 validation_failed` for invalid target values/viewer targets, `403 forbidden` for disallowed acting roles/ownership, and `409 invalid_state` for closed cases. Preserve standard error envelope shape already used by the mock. Error precedence and the ambiguity between acting viewers and viewer targets are open questions, not settled requirements.

CR-031 names `x-user-id` as the acting-user header. Extend `AppContext` in `src/App.tsx` to expose an acting ID, initially associated with the existing role-switcher defaults if that product behavior is confirmed. The mock should resolve that ID against its seeded users and derive the role from the user record. Assignment checks belong in the handler as well as in `src/features/cases/model/permissions.ts`; client-side gating is only a UX aid. Existing escalation code and tests use `x-mock-role`/`x-mock-user`, so migrate or temporarily support those headers consistently rather than attributing events differently across endpoints.

For the list filter, use a URL value for “Me” that is resolved using the acting ID, not a hard-coded agent ID. A proposed URL shape is `assignee=me` or `assignee=unassigned`; its final name and API encoding need confirmation.

### Activity events and history API

Maintain activity in the MSW mock as API-owned data. The mock must append entries as it handles case creation, status/priority updates in `PATCH`, assignment, escalation, and de-escalation. Assignment event type depends on prior and next values: `assigned` for null-to-user, `unassigned` for user-to-null, and `reassigned` for user-to-different-user. Record `from`/`to` for status, priority, and assignment changes, and preserve the reason in escalation/de-escalation events. A single operation that changes multiple tracked fields must produce an event for each changed field. Ensure the case change and its activity entries are applied together in the mock handler.

Implement `GET /api/cases/:id/activity?limit=20&before=<id>` with the CR-031 response `{ "items": [...], "next_before": "<id>" | null }`. Order entries newest first. Use an exclusive cursor and stable tie-break ordering once confirmed; the exact cursor validation and tie policy are open questions. Do not expose a client-write activity endpoint.

The API must define how it records `created` events for pre-seeded cases, which currently have no creator metadata. Also ensure every client operation that needs an actor supplies the agreed identity header.

### React Query hooks, keys, and cache behavior

The provider in `src/main.tsx` is already available. Add focused hooks under `src/features/cases/hooks/` and establish predictable keys for case lists, case details, users, and per-case activity (for example, `['cases', filters]`, `['case', id]`, `['users']`, and `['case', id, 'activity']`). These are proposed conventions, not existing keys.

List/detail reads currently bypass the Query cache, so invalidating keys alone will not refresh those screens. Move affected reads to query hooks or explicitly refetch. After assignment, update or refetch the detail from the server response, invalidate the case-list queries (assignment and status may both change), and refresh activity. Use paged/infinite-query behavior for activity; avoid optimistic assignment because the server applies the permission rules and possible status transition.

### List and detail UI

In `src/features/cases/components/CaseList.tsx`, add an assignee column using user names rather than exposing IDs as the primary label; reuse `GET /api/users` unless a better existing shared user model is added. Add an accessible “Assigned to” filter with “Unassigned” and “Me,” preserve unrelated search parameters, and reset `page=1` when it changes. Extend `GET /api/cases` mock filtering to resolve “Me” using the actor ID.

In `src/features/cases/components/CaseDetails.tsx`, always show the assignee to viewers and other roles. Let an agent assign an unassigned case to themselves and unassign only their own case. Let an admin assign to any agent/admin, reassign, or unassign. Hide all assignment controls for viewers and closed cases. Use a labelled control and an accessible live announcement for a successful change or failure.

Add a timeline section using `<ol>`/`<li>` or another semantic list structure, newest first. Render a user-friendly actor name and action summary; provide relative time plus an absolute timestamp available on hover and keyboard focus. Add “Show more” only when the activity response indicates another page. Formatting details should reflect the final event schema.

### Automated testing

- **Unit:** Extend `src/features/cases/model/permissions.test.ts` with actor role, ownership, assignment target, and case-state combinations. Add DTO/schema and mapping tests alongside `src/features/cases/model/case.test.ts` or the focused activity model.
- **Integration:** Extend `src/features/cases/api/handlers.test.ts` for endpoint success and failure status codes, header/user validation, self-only agent rules, admin behavior, viewer-target validation, closed cases, auto-transition, event completeness/actor identity, pagination order/cursor, and reset isolation.
- **Component:** Extend `CaseList.test.tsx` for assignee filtering and URL retention; extend `CaseDetails.test.tsx` for visible names, role controls, announcements, timeline semantics, time content, and “Show more.”
- **E2E/accessibility:** Extend `tests/caseflow-workflows.spec.ts` for assignment and filter/timeline journeys and `tests/caseflow-a11y.spec.ts` for keyboard and semantic accessibility. Keep Cypress coverage aligned only if the project requires both E2E suites to cover new journeys.

## 6. Risks, Assumptions and Open Questions

### Risks

| Risk | Why it matters | Recommendation |
|---|---|---|
| `x-user-id` versus `x-mock-role`/`x-mock-user` | Existing escalation requests and tests use the old pair; new activity attribution and authorization need one consistent identity. | Confirm and migrate the mock and all actor-producing client calls together. Avoid accepting contradictory identities. |
| Existing writes omit actor identity | Case creation and general `PATCH` currently send no actor headers, but create/status/priority events require an actor. | Add the agreed identity to those requests and define server behavior for missing/unknown IDs. |
| Seeded cases have no creator | Their required `created` event cannot truthfully identify a creator from current data. | Decide whether to use a documented system actor, omit historical seed events, or add deterministic seed actor metadata. |
| In-memory activity lifecycle | MSW activity disappears on reload and could leak between tests unless reset. | Define seed/reset behavior explicitly; clear activity in `POST /api/test/reset` and verify test isolation. |
| Multiple changes per request | A `PATCH` may change status and priority together; assigning a new case also changes status. | Record one event per changed tracked field and apply the case update and entries together. |
| Cache invalidation without cached reads | Current list/detail reads are not React Query queries. Invalidating keys alone has no effect. | Migrate the affected reads or use explicit refetching as part of the task. |
| Existing docs/tests are not fully synchronized | `docs/adr/0002-state-management.md` and `docs/test-strategy.md` describe earlier state/testing status than the current code. | Follow existing code and test files as the implementation baseline; update other docs only if separately authorized. |

### Assumptions and unresolved decisions

| Topic | Status |
|---|---|
| Acting viewer versus viewer target | **Open:** CR-031 says `400 validation_failed` for “a viewer or unknown user,” while role authorization separately implies a forbidden actor. **Recommendation:** viewer as the acting user gets `403 forbidden`; viewer/unknown target assignee gets `400 validation_failed`. Confirm before implementation. |
| Error check order | **Open:** CR-031 specifies error categories but not precedence. **Recommendation:** follow existing escalation ordering where applicable: identity/authorization, case lookup, body/target validation, then closed-state conflict. Confirm whether a closed-case request with an invalid target should return 400 or 409. |
| Actor header migration | **Open:** CR-031 specifies `x-user-id`; current escalation contract uses `x-mock-role` and `x-mock-user`. **Recommendation:** use the user ID as the source of truth and derive role from the seeded user. Confirm whether old headers should be removed immediately or temporarily supported. |
| Available identity in UI | **Open:** The current role switcher maps each role to one fixed user; agents have two seeded identities. **Assumption for estimates only:** use a stable default user per role until a user selector is requested. |
| Activity schema | **Open:** CR-031’s example shows generic nullable fields but does not define per-type `from`, `to`, or `reason` types. **Recommendation:** use a discriminated event union and represent status, priority, and user-ID changes explicitly. |
| Seed creation activity | **Open:** Seed cases do not carry a creator. Decide whether to generate deterministic creation events with a system actor or only record creation for cases created after the feature is enabled. |
| Cursor semantics | **Open:** Define whether `before` is exclusive, how equal timestamps are ordered, and behavior for an unknown cursor. **Recommendation:** use a unique activity ID as an exclusive cursor and sort by timestamp plus stable ID tie-break. |
| Reset and persistence | **Assumption:** the mock is in-memory like the current cases store. Reset should clear/reseed activity alongside cases; persistence across a full page reload is not expected unless specifically required. |
| Filter encoding | **Open:** CR-031 requires “Unassigned” and “Me” in the URL but gives no parameter name. **Proposal:** `assignee=unassigned|me`, with “Me” resolved from `x-user-id`. |
| Day 15 time | **Risk/open:** estimated implementation is 12.5–18 hours, excluding the Hour 1 plan. Confirm available Day 15 hours and whether work may continue beyond that day; do not silently reduce coverage. |

## 7. Implementation Sequence

1. **Resolve contract blockers:** agree on identity header behavior, assignment error semantics, filter parameter, activity event fields, seeded creation actor, cursor rules, and Day 15 capacity. These decisions affect the API and test fixtures.
2. **Add domain and permission rules:** create activity types/schemas and assignment permission tests; extend app identity context. This is the foundation for API checks and UI visibility.
3. **Implement assignment API:** add target validation, authorization, closed-case rejection, and automatic `new` to `in_progress`; verify the status/response and error cases through handler tests.
4. **Implement activity recording and pagination:** instrument create, update, assignment, escalation, and de-escalation handlers; implement the read endpoint and reset behavior; verify event types, actor attribution, ordering, and cursor pages.
5. **Integrate React Query:** add keys/hooks and connect list/detail/activity reads and mutation refresh behavior. This depends on stable API contracts and must account for the current uncached reads.
6. **Build the list and details UX:** add assignee names/filter and URL behavior, then assignment controls and activity timeline. This depends on identity, API, and query work; viewer/closed-case restrictions must match server rules.
7. **Complete automated coverage:** add unit, API integration, component, and Playwright coverage as each slice lands; finish keyboard/accessibility assertions for assignment and timeline.
8. **Final validation:** run the focused Vitest tests, relevant Playwright checks, then project typecheck/build and lint. Resolve regressions before treating CR-031 as complete.

The critical dependency chain is **identity/domain → API authorization and event contract → cache hooks → UI**, with tests added throughout and full validation after all implementation work.
