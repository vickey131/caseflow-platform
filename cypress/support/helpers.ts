// Shared helpers for the Cypress specs. supportFile is disabled, so specs import these directly.

// The ui-kit renders <label for=id>, so resolve a form control through its label text
// (Cypress has no built-in getByLabel; this is what @testing-library/cypress would do).
export function byLabel(text: RegExp | string) {
  return cy.contains('label', text).then(($label) => cy.get(`[id="${$label.attr('for')}"]`));
}

export const casesTable = () => cy.get('table');

// MSW runs in the browser, so the reset must be a fetch made from the page itself.
// Retries because the service worker may not control the page on the very first load.
export function resetMockApi(attempts = 10): void {
  cy.window().then((win) =>
    win.fetch('/api/test/reset', { method: 'POST' }).then((res) => {
      if (res.status === 204) return;
      if (attempts <= 1) throw new Error(`reset failed with ${res.status}`);
      cy.wait(200);
      resetMockApi(attempts - 1);
    }),
  );
}

// Starts each MSW-backed test from known data.
export function visitFresh(path = '/') {
  cy.visit(path);
  resetMockApi();
}

// Creates a case through the UI and leaves the page on its detail view.
export function createCase(title: string) {
  cy.visit('/cases/new');
  byLabel(/^Title/).type(title);
  byLabel(/^Description/).type('Created by Cypress');
  byLabel(/^Customer/).select('Northwind Health (cust-1)');
  cy.contains('button', 'Create case').click();
  cy.location('pathname').should('match', /\/cases\/(?!new$)[^/]+$/);
  cy.contains('h2', title).should('be.visible');
}

// Same trick as the Playwright mockedTest fixture: MSW's service worker answers /api/* before
// cy.intercept can see the request, so swap the MSW module for a no-op worker first.
export function disableMsw() {
  cy.intercept('**/src/mocks/browser.ts*', {
    headers: { 'content-type': 'text/javascript' },
    body: 'export const worker = { start: async () => {} };',
  });
}

const customer = { id: 'cust-1', name: 'Northwind Health', email: 'it@northwind.example' };

export function caseDto(n: number, title: string) {
  return {
    id: `c-${n}`,
    reference: `CF-${n}`,
    title,
    description: 'Stubbed by cy.intercept',
    status: 'new',
    priority: 'high',
    category: 'bug',
    customer,
    assignee_id: null,
    tags: [],
    created_at: '2026-11-01T10:00:00.000Z',
    updated_at: '2026-11-01T10:00:00.000Z',
    due_at: null,
    escalation: null,
  };
}

export const listBody = (...items: ReturnType<typeof caseDto>[]) => ({
  items,
  page: 1,
  page_size: 20,
  total: items.length,
});
