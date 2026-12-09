import { byLabel, casesTable, visitFresh } from '../support/helpers';

// Port of tests/caseflow-workflows.spec.ts: "filter cases by status and priority".
describe('Case list filters', () => {
  beforeEach(() => visitFresh('/cases'));

  it('filters cases by status and priority', () => {
    byLabel(/^Status/).select('New');
    cy.location('search').should('include', 'status=new');
    casesTable().find('td').contains(/^New$/).should('be.visible');
    casesTable().find('td').contains(/^(In progress|Resolved)$/).should('not.exist');

    byLabel(/^Priority/).select('Urgent');
    cy.location('search').should('include', 'priority=urgent');
    casesTable().find('td').contains(/^Urgent\b/).should('be.visible');
    casesTable().find('td').contains(/^(Low|Medium|High)\b/).should('not.exist');
  });
});
