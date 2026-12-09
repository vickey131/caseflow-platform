describe('CaseFlow application', () => {
  it('loads the cases page', () => {
    cy.visit('/cases');
    cy.contains('Cases').should('be.visible');
  });
});