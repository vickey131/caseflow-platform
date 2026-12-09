import { caseDto, disableMsw, listBody } from '../support/helpers';

// Port of tests/caseflow-route-mocking.spec.ts and tests/caseflow-resilience.spec.ts:
// stub /api/cases, show the error state, then recover on Retry.
describe('Case list resilience (cy.intercept)', () => {
  // A flag, not a call count: StrictMode runs the load effect twice in dev.
  let failing: boolean;

  beforeEach(() => {
    failing = true;
    disableMsw();
    cy.intercept({ method: 'GET', pathname: '/api/cases' }, (req) => {
      if (failing) return req.reply({ statusCode: 500, body: {} });
      req.reply({ statusCode: 200, body: listBody(caseDto(9003, 'Recovered case')) });
    }).as('cases');
  });

  it('shows an error, then recovers when Retry succeeds', () => {
    cy.visit('/cases');
    cy.get('[role="alert"]').contains('Failed to load cases (500)').should('be.visible');

    cy.then(() => {
      failing = false;
    });
    cy.contains('button', 'Retry').click();
    cy.contains('a', 'CF-9003').should('be.visible');
    cy.get('[role="alert"]').should('not.exist');
  });

  it('rejects a response with the wrong shape', () => {
    failing = false;
    cy.intercept({ method: 'GET', pathname: '/api/cases' }, { body: { items: 'nope' } });
    cy.visit('/cases');
    cy.get('[role="alert"]').contains('Invalid cases response').should('be.visible');
    cy.contains('button', 'Retry').should('be.visible');
    cy.get('table').should('not.exist');
  });
});
