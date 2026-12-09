import { byLabel, createCase, visitFresh } from '../support/helpers';

// Port of tests/caseflow-workflows.spec.ts: "create a case" + "change the status of a case".
describe('Case workflow', () => {
  beforeEach(() => visitFresh());

  it('creates a case', () => {
    createCase('Cypress created case');
    cy.contains('Status: New').should('be.visible');
  });

  it('rejects an empty form', () => {
    cy.visit('/cases/new');
    cy.contains('button', 'Create case').click();
    cy.get('[role="alert"]').contains('Validation failed').should('be.visible');
    cy.location('pathname').should('eq', '/cases/new');
  });

  it('changes the status of a case', () => {
    createCase('Cypress status change case');
    byLabel('Change status').select('In progress');
    cy.contains('button', 'Update status').click();
    cy.contains('Status: In progress').should('be.visible');
  });
});
