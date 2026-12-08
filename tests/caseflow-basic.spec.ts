import { test, expect } from '@playwright/test';

test.describe('CaseFlow basics', () => {
  test('application loads with header, navigation and main area', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1, name: 'CaseFlow' })).toBeVisible();
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Cases', exact: true })).toBeVisible();
    await expect(page.getByLabel('Role')).toBeEnabled();
  });

  test('user can navigate between Cases and New case', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('link', { name: 'Cases', exact: true }).click();
    await expect(page).toHaveURL(/\/cases$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Cases' })).toBeVisible();

    await page.getByRole('link', { name: 'New case' }).click();
    await expect(page).toHaveURL(/\/cases\/new$/);
    await expect(page.getByRole('heading', { name: 'Create case' })).toBeVisible();
  });

  test('case list shows a table with columns, case links and pagination', async ({ page }) => {
    await page.goto('/cases');

    const table = page.getByRole('table', { name: 'Cases' });
    await expect(table).toBeVisible();

    for (const name of ['Reference', 'Title', 'Status', 'Priority', 'Updated at']) {
      await expect(table.getByRole('columnheader', { name })).toBeVisible();
    }

    // Many rows match; .first() makes the intent explicit and avoids a strictness error.
    await expect(table.getByRole('link', { name: /^CF-\d+$/ }).first()).toBeVisible();

    const pagination = page.getByRole('navigation', { name: 'Pagination' });
    await expect(pagination.getByRole('button', { name: 'Next page' })).toBeEnabled();
    await expect(pagination.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  });

  test('search and filter controls are available and search narrows the list', async ({ page }) => {
    await page.goto('/cases');

    const search = page.getByLabel('Search cases');
    for (const control of [
      page.getByLabel('Status'),
      page.getByLabel('Priority'),
      search,
      page.getByLabel('Escalated only'),
      page.getByLabel('Cases per page'),
    ]) {
      await expect(control).toBeVisible();
      await expect(control).toBeEnabled();
    }
    await expect(search).toHaveValue('');

    await search.fill('CF-1001');

    const table = page.getByRole('table', { name: 'Cases' });
    await expect(table.getByRole('link', { name: 'CF-1001' })).toBeVisible();
    // Header row + exactly one matching case row.
    await expect(table.getByRole('row')).toHaveCount(2);
  });
});
