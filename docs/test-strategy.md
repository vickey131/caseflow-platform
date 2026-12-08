## 1. Test levels

| Level | Scope | Tools | Existing example |
|---|---|---|---|
| Unit | Pure logic: schemas, mapping, permission rules, date rules | vitest | `model/case.test.ts` (`caseDtoSchema`, `mapCaseDto`, `escalationReasonSchema`, `isOverdue`); `model/permissions.test.ts` (`can`, `canTransition` role × status matrix) |
| Integration | Several units together, real `fetch` through the mock API | vitest + msw node server | `api/handlers.test.ts` (escalate/de-escalate 200/403/404/400/409, `escalated=true` filter and ordering) |
| Component | One screen or component in jsdom, network stubbed | Testing Library, `MemoryRouter`, `vi.stubGlobal('fetch')` | `CaseList.test.tsx` (URL filters, sort, Retry); `CaseDetails.test.tsx` (status PATCH, optimistic rollback, viewer gating); `App.test.tsx`; `RouteError.test.tsx` |
| E2E | Whole app in a real browser, user journeys across routes | **None yet** (tool chosen in a later hour) | n/a. Hooks that already exist: the MSW browser worker (`src/mocks/browser.ts`) and `POST /api/test/reset` |

Rule of thumb: test each risk at the cheapest level that can catch it. Unit tests are fast and precise. E2E tests are slow and brittle, so keep them for journeys that cross layers.

## 2. Risk-based approach

Score each risk by likelihood × impact (L/M/H). Test depth follows the score:

- **High**: covered at more than one level, and at least one test on the failure path.
- **Medium**: one focused test at the cheapest level.
- **Low**: covered indirectly or accepted.

Re-score when the code changes. A gap found in review (see the Limitations section) becomes a new risk row.

## 3. CaseFlow risks mapped to test levels

| # | Risk | Score | Level(s) | Why | Status |
|---|---|---|---|---|---|
| 1 | Invalid status transition (e.g. `new → closed`) is allowed | H | Unit + Integration | `TRANSITIONS` and `canTransition` are pure rules. The server's 409 `invalid_transition` needs the API layer. | Unit covered. `PATCH` 409 not covered. |
| 2 | Wrong role can act (agent closes or reopens, viewer edits) | H | Unit + Component | The `can()` matrix is cheap to test exhaustively. Component tests check the UI actually hides the controls. | Covered in `permissions.test.ts`, `CaseDetails.test.tsx`, `App.test.tsx`. **Server has no role check on `PATCH`.** |
| 3 | Escalation breaks rules or returns errors in the wrong order | H | Integration | Order is 403 → 404 → 400 → 409 and depends on headers, state and body together. | Covered in `handlers.test.ts`. |
| 4 | API response shape drifts from the DTO | M | Unit | `caseDtoSchema` and `mapCaseDto` throw on bad data. Table-style cases are fast. | Covered in `case.test.ts`. |
| 5 | Optimistic status update is not rolled back after a failed PATCH | M | Component | Needs rendered state plus a controlled failing `fetch`. | Covered in `CaseDetails.test.tsx`. |
| 6 | Filters, sort or page are lost or wrong in the URL | M | Component + E2E | `useSearchParams` behaviour is testable in `MemoryRouter`. Reload and back-button behaviour needs a real browser. | Component covered in `CaseList.test.tsx`. E2E missing. |
| 7 | Overdue flag wrong at the boundary (exactly 24h, status, priority) | M | Unit | A pure function of `now`, so no UI is needed. | Covered in `case.test.ts`. |
| 8 | Case creation rejects valid input or accepts invalid input | H | Component + Integration + E2E | Form validation, `POST /api/cases` 400 `validation_failed` and the redirect to the list are all involved. | **Untested** (no `CaseCreate` test, no `POST` handler test). |

## 4. What E2E should cover

Keep E2E to a few journeys that matter to the business and cross several layers (router, form, API, list):

1. **Create a case**: as an agent, open "New case", submit valid data, then see the case in the list and open it.
2. **Find a case**: filter by status/priority, sort and search, reload the page (state survives in the URL), open a result.
3. **Status lifecycle**: `new → in_progress → resolved`, then an admin closes it. Check that an agent cannot close it.
4. **Escalation**: an agent escalates with a reason (10–500 characters), and the case moves to the top of the list. An admin de-escalates.
5. **Read-only role**: a viewer sees cases but no create, edit, status or escalate controls.
6. **Failure and recovery**: an unknown case id shows not-found. A forced 500 (`x-mock-fail`) shows an error with Retry, and Retry loads the data.

Not E2E (cover lower down): the full permission matrix, field-by-field validation, the overdue boundary and error-code ordering.

## 5. Test data and isolation

**Data**
- The mock API is seeded deterministically (`mulberry32`, `SEED`, `BASE_TIME`): 1000 cases, 4 users, 12 customers. Tests can rely on the same data every run.
- Component tests use inline DTO objects (e.g. `caseDto` in `CaseDetails.test.tsx`, `jsonResponse()` in `CaseList.test.tsx`). Keep them small, and set only the fields the test is about.
- Time is controlled with a fixed `now` (`isOverdue(item, now)`) or `BASE_TIME`, never the real clock.
- Failures and latency are injected with `x-mock-fail` (404/409/500) and `x-mock-delay`, not by editing handlers.

**Isolation**
- Integration: `POST /api/test/reset` in `beforeEach` re-seeds the in-memory array, so one test's PATCH cannot leak into the next. The msw server starts in `beforeAll` and closes in `afterAll`.
- Component: `vi.stubGlobal('fetch', …)` in `beforeEach`. In `afterEach`: `cleanup`, `vi.unstubAllGlobals`, `vi.clearAllMocks`. A new `QueryClient` per render so cached data does not carry over.
- E2E (when added): reset before each test and use the seeded users. Each test finds or creates its own case and does not depend on test order or on data another test changed.
- No shared mutable state, no order dependence, no real network.
