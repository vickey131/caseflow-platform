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

## 6. Debugging a failing E2E test with a trace

Worked example: I broke a test on purpose and diagnosed it from the trace alone.

**1. The deliberate break.** In `tests/caseflow-workflows.spec.ts`, test "change the status of a case", the button locator was changed from `{ name: 'Update status' }` to `{ name: 'Update state' }`. This simulates a common real failure: the UI label changed, or the test has a typo.

**2. Run with tracing forced on.** The config only records a trace `on-first-retry`, and local runs have no retries, so no trace exists by default. Override it:

```
npx playwright test -g "change the status" --trace on
```

**3. Read the failure.** The report said `locator.click: Test timeout of 30000ms exceeded`, with `waiting for getByRole('button', { name: 'Update state' })`. A timeout on a locator means the element never matched. It does not say whether the app or the test is wrong. The trace answers that.

**4. Open the trace.**

```
npx playwright show-trace test-results/<test-folder>/trace.zip
```

In the viewer:
- **Actions list (left):** every step before the click is green (`Navigate`, `Fill`, `Fill`, `Select option`, `Click`, `toHaveURL`, the select of "In progress"). The last `Click` is red and waited the whole 30s. So the app reached the right page, and only the final locator failed.
- **Before/After snapshot tabs:** show the DOM at that moment. The page was the case details for "E2E status change case" with "In progress" selected in the dropdown.
- **Locator / Call tab:** lists the exact locator and the retries.
- **Network tab:** check for failed requests. This is how you tell a locator problem from an API problem.
- **Console tab:** only an MSW warning about `GET /cases/new` (harmless noise).

The same snapshot is also saved as text in `test-results/<test-folder>/error-context.md` (accessibility tree). It listed `button "Update status"` inside `region "Update status"`.

**5. Diagnosis.** The element exists but its accessible name is "Update status", not "Update state". This is a **test bug (wrong locator)**, not a product bug. Fix: restore the locator to `getByRole('button', { name: 'Update status' })`. The test then passed.

**Triage checklist** (use the trace to choose):

| What the trace shows | Likely cause | Fix |
|---|---|---|
| Element absent, page is on the wrong route or still loading | Product bug or missing wait | Fix the app, or assert on the loaded state first |
| Element present with a different name or role | Stale or wrong locator | Update the locator (prefer `getByRole` / `getByLabel`) |
| Element present but covered, disabled or detached | Timing or overlay | Wait on the enabling condition, not a fixed sleep |
| Request is 4xx/5xx in the Network tab | API or mock data issue | Check the handler, `x-mock-fail` / `mock_fail` params |

**Tips**
- Do not raise the timeout to make a locator failure go away. Fix the locator.
- In CI, `on-first-retry` records the trace on the retry run, so download the `playwright-report` artifact and open the trace from there.
- `test-results/` and `playwright-report/` are git-ignored; do not commit traces.

## 7. Parallel execution results (Day 13 – Hour 5)

Full suite run across all 5 Playwright projects (chromium, firefox, webkit, mobile-chrome, mobile-safari):

```
npx playwright test --workers=4 --repeat-each=3
```

| Metric | Result |
|---|---|
| Total runs | 375 |
| Passed | 366 |
| Failed | 0 |
| Skipped | 9 |
| Retries | 0 |
| Flaky tests | None observed |

**Skips are intentional.** The keyboard-focus test in `tests/caseflow-a11y.spec.ts` is skipped on mobile (no physical keyboard) and on WebKit (links are skipped when tabbing by default). That is 3 projects (mobile-chrome, mobile-safari, webkit) × 3 repeats = 9 skips.

**Harmless warnings in the dev-server output:**
- MSW "intercepted a request without a matching request handler" for page navigations such as `GET /cases`, `/cases/new` and `/cases/<id>`. These are app routes, not API calls, and do not affect results.
- React Router "No `HydrateFallback` element provided to render during initial hydration".
