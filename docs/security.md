# Security (Day 10 – Hour 2)

## Scope and status
CaseFlow is a React SPA (Vite) that talks to `/api/*`. The API is currently mocked in the browser with MSW. **There is no authentication, and no token handling.** This document records the current state and the mitigations to apply when those pieces are added. "Not implemented" means exactly that.

## Threat list

| Threat | Current state | Mitigation / next step |
|---|---|---|
| XSS via `dangerouslySetInnerHTML` | **Not used.** No `innerHTML`, `eval` or `dangerouslySetInnerHTML` in `src/`. Case fields (title, customer name, reference, route `:id`) are rendered as JSX text, which React escapes. | Keep it that way: no `dangerouslySetInnerHTML` without review. If rich text is ever needed, sanitise it with a vetted library (not implemented). Never build `href`/`src` from untrusted data without checking the scheme. |
| Input handling / sanitisation | **No sanitisation.** API responses are validated (not sanitised) by the Zod schema in `model/case.ts` (types, enums, length limits, email, ISO dates). Filters and search go through `URLSearchParams`; status/priority come from fixed option lists. `page` and `page_size` are read from the URL without client-side clamping; the API validates them. Case creation/editing is not built, so there is no write path yet. | Validate forms with Zod when create/edit is built. Treat client validation as UX only; the backend must validate and encode. Escaping on output (React) is the XSS defence, not input stripping. |
| Token storage | **None.** No tokens, no `localStorage`/`sessionStorage`/`document.cookie`, no `Authorization` header. | When auth is added, see trade-offs below. |
| Vulnerable dependencies | `npm audit` reports **0 vulnerabilities** (see below). | Re-run `npm audit` regularly and in CI (not configured today). Commit the lockfile. |
| Client-side authorisation | **None in the UI.** The mock API has users with `admin`/`agent`/`viewer` roles, but no component checks a role. | Enforce authn/authz on the backend (as ADR 0001 states). UI role gating, if added, only hides controls. |
| Mock service worker in all builds | `src/main.tsx` always calls `worker.start()`, so the MSW worker is also registered in a production build. | Before a real backend exists this is intentional. Gate it to development when the real API is connected (not changed here). |

## Token storage trade-offs (guidance, nothing implemented)

| Option | Benefit | Risk |
|---|---|---|
| In-memory (JS variable) | Not persisted; not readable from storage | Still readable by XSS while the page is open; lost on reload (needs a refresh mechanism) |
| `localStorage` / `sessionStorage` | Simple; survives reload (local) | Any XSS can read and exfiltrate it |
| `HttpOnly; Secure; SameSite` cookie | JS cannot read it | Needs CSRF protection and a same-site backend; requests rely on `credentials` settings |

A backend-set HttpOnly cookie is generally the safer default for a same-site SPA. The choice should be made together with the backend design.

## Dependency audit (2026-11-30)
- `npm audit`: found 0 vulnerabilities.
- `npm audit --omit=dev`: found 0 vulnerabilities.
- **No dependency changes were made.** `npm outdated` lists only newer versions, none of which is a security fix.
- `innovations-ui-kit` is installed from GitHub (`#v1.0.0`, locked to a commit). `npm audit` relies on the registry advisory database, so this package is not meaningfully covered and must be reviewed by hand.

## Limitations
- Client-side code runs in the user's browser and can be modified; nothing in the SPA is a security boundary.
- This is a documentation review of the repository at this commit, not a penetration test. Response headers and hosting configuration are outside the repository and were not assessed.
