# Playwright vs Cypress in CaseFlow

Three critical flows from the Playwright suite (`tests/`) are ported to Cypress (`cypress/e2e/`): create and change status (`case-workflow.cy.ts`), list filtering (`case-filters.cy.ts`), and stubbed-API error and retry (`case-list-resilience.cy.ts`). Shared helpers are in `cypress/support/helpers.ts`. All 7 Cypress tests, including the smoke spec, passed headless in about 11 seconds. Run them with `npm run test:cypress` while the dev server is up on `127.0.0.1:5173`.

Not ported: axe accessibility specs, the stale-response race, the injected save failure, and the Firefox/WebKit/mobile projects. I also did not measure Cypress's interactive runner.

## Main findings

- **Locators:** Playwright has built-in role and label locators. Cypress needed a custom `byLabel` helper, and its role queries are weaker because they don't check accessible names.
- **Waiting:** both retry assertions, and no explicit sleeps were needed. Cypress's command queue means shared state must change inside `cy.then()`.
- **Stubbing:** the MSW service worker hides `/api/*` from both tools. The same fix works in both: swap the MSW module for a no-op worker (`page.route` vs `cy.intercept`).
- **Isolation:** Playwright gives each test a fresh context. Cypress keeps the service worker between tests, so each MSW-backed test resets the mock API.
- **Browsers and devices:** Playwright covers five projects, including mobile and WebKit. Cypress has fewer browsers and no device presets, so it would likely have missed the mobile layout bug (`c290fd3`).
- **Parallelism and setup:** Playwright runs in parallel and starts the dev server itself. Cypress runs specs serially and needs the server started separately.

## Recommendation

Keep Playwright as the primary E2E tool. Keep the Cypress ports as a comparison suite and leave them out of CI. If the team prefers Cypress for authoring, add `@testing-library/cypress` first so locators match the Playwright ones.
