# ADR 0002: State management for CaseFlow

## Context

CaseFlow is a client-rendered SPA ([ADR 0001](0001-rendering-strategy.md)) with three routes: case list, case create and case detail. `docs/architecture.md` classifies state into five types: server, URL, form, local UI and global client state.

The app needs to:
- Keep list filters, sort and page in the URL so views can be shared and survive reloads.
- Load, create, edit, change the status of, and escalate cases through an API (currently mocked with MSW).
- Show loading, error and retry states, and cancel stale requests when the URL changes.
- Share one piece of cross-route state: the simulated user role.

At the time of writing there are about 1,300 lines of component code, no state library, and no shared cache between routes.

## Decision

Use React's built-in state and React Router. Add no state-management library for now.

| State type | Mechanism | Where |
|---|---|---|
| URL state | `useSearchParams` (`status`, `priority`, `q`, `sort`, `page`, `page_size`, `escalated`); the URL is the single source of truth and the API query is derived from it | `CaseList` |
| Server state | `useState` plus `useEffect` with `fetch` and an `AbortController`. Responses are validated and mapped with `mapCaseDto` before they enter state | `CaseList`, `CaseDetails` |
| Mutations | Direct `fetch` calls from event handlers. Status changes are optimistic and roll back on failure. Escalation and edit wait for the response | `CaseDetails`, `CaseCreate` |
| Form state | Local `useState` per form, with server field errors mapped onto inputs | `CaseCreate`, `CaseDetails` (edit) |
| Local UI state | Local `useState` (`loading`, `saving`, `editing`, errors) | Owning component |
| Global client state | `useState` in the `App` shell, passed to routes with React Router `Outlet` context (`AppContext`) | `App.tsx` |

Rules that follow from this:
1. Anything that should be shareable or reload-safe lives in the URL, not in component state.
2. Remote data is never stored in global state. Each route fetches its own data.
3. Components validate API data at the boundary (`mapCaseDto`) and keep only mapped `Case` objects in state.
4. Every effect that fetches must abort on cleanup and ignore `AbortError`.
5. The role in `AppContext` controls UI visibility only; the backend is the authority (see `docs/security.md`).

## Alternatives considered

### TanStack Query (or SWR) for server state
Would give caching, request deduplication, retries, background refetch and mutation helpers, and would remove the duplicated load/error/abort code. Not adopted yet because there are only two read sites, nothing is shared between routes, and a dependency plus provider is more than that needs. This is the most likely next step (see "Revisit when").

### Redux Toolkit / Zustand / Jotai for global state
The only global value is the simulated role. Outlet context is enough, and a store would add indirection with no benefit. It would also tempt people to put server data in it.

### React Context provider for the role
Equivalent to Outlet context at this size. Outlet context is already in use and needs no extra provider. A provider becomes preferable if components outside the route tree need the role.

### `useReducer` for `CaseDetails`
`CaseDetails` holds 13 `useState` values. A reducer would group them and make transitions explicit. Deferred, not rejected; it is listed in `docs/tech-debt.md`.

## Consequences

### Positive
- No new dependencies and no provider tree. State is easy to trace.
- Shareable, bookmarkable list views and working back/forward navigation.
- Stale responses are cancelled, so a fast filter change cannot show old results.
- The mocked API can be replaced by a real one without changing the state structure.

### Trade-offs
- Loading, error, abort and validation logic is duplicated in `CaseList` and `CaseDetails`.
- There is no cache. Returning to the list always refetches, and a created or edited case reaches an already-loaded list only through a refetch.
- There is no retry or backoff beyond the list's manual retry button.
- Optimistic status updates are hand-rolled and only cover that one mutation. Concurrent edits are not handled.
- The role resets to `agent` on every page reload because it is not persisted.
- `CaseDetails` has a large number of independent state variables.

## Revisit when

Adopt TanStack Query (and record that in a new ADR) if any of these happen:
- A third screen needs case data, or two screens must show the same case consistently.
- We need caching, polling or background refresh, or request deduplication.
- The real backend arrives and needs auth-token handling, retries or global error handling.

Introduce a client store only if state shared across distant features appears that is neither server data nor URL state.
