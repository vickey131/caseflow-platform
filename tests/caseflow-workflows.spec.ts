import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

async function fillAndSubmitNewCase(page: Page, title: string) {
  await page.goto('/cases/new');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Description').fill('Created by Playwright');
  await page.getByLabel('Customer').selectOption({ label: 'Northwind Health (cust-1)' });
  await page.getByRole('button', { name: 'Create case' }).click();
  await expect(page).toHaveURL(/\/cases\/(?!new$)[^/]+$/);
  await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
}

test.describe('CaseFlow workflows', () => {
  test('create a case', async ({ page }) => {
    await fillAndSubmitNewCase(page, 'E2E created case');
    await expect(page.getByText('Status: New')).toBeVisible();
  });
  test('form validation rejects missing and invalid fields', async ({ page }) => {
    await page.goto('/cases/new');
    await page.getByRole('button', { name: 'Create case' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Validation failed' })).toBeVisible();
    await expect(page).toHaveURL(/\/cases\/new$/);

    await page.getByLabel('Title').fill('abc');
    await page.getByLabel('Customer').selectOption({ label: 'Northwind Health (cust-1)' });
    await page.getByRole('button', { name: 'Create case' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Validation failed' })).toBeVisible();
    await expect(page).toHaveURL(/\/cases\/new$/);
  });

  test('change the status of a case', async ({ page }) => {
    await fillAndSubmitNewCase(page, 'E2E status change case');
    await page.getByLabel('Change status').selectOption({ label: 'In progress' });
    await page.getByRole('button', { name: 'Update status' }).click();
    await expect(page.getByText('Status: In progress')).toBeVisible();
  });

  test('filter cases by status and priority', async ({ page }) => {
    await page.goto('/cases');
    const table = page.getByRole('table', { name: 'Cases' });

    await page.getByLabel('Status').selectOption({ label: 'New' });
    await expect(page).toHaveURL(/status=new/);
    await expect(table.getByRole('cell', { name: 'New', exact: true }).first()).toBeVisible();
    await expect(table.getByRole('cell', { name: 'In progress', exact: true })).toHaveCount(0);
    await expect(table.getByRole('cell', { name: 'Resolved', exact: true })).toHaveCount(0);

    await page.getByLabel('Priority').selectOption({ label: 'Urgent' });
    await expect(page).toHaveURL(/priority=urgent/);
    await expect(table.getByRole('cell', { name: /^Urgent\b/ }).first()).toBeVisible();
    await expect(table.getByRole('cell', { name: /^(Low|Medium|High)\b/ })).toHaveCount(0);
  });

  test('edit an existing case', async ({ page }) => {
    await fillAndSubmitNewCase(page, 'E2E edit case');
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editForm = page.getByRole('region', { name: 'Edit case' });
    await editForm.getByLabel('Title').fill('E2E edited title');
    await editForm.getByLabel('Priority').selectOption({ label: 'High' });
    await editForm.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'E2E edited title' })).toBeVisible();
    await expect(page.getByText('High', { exact: true })).toBeVisible();
  });

  test('navigate between list, details and create pages', async ({ page }) => {
    await page.goto('/cases');
    await page
      .getByRole('table', { name: 'Cases' })
      .getByRole('link', { name: /^CF-\d+$/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/cases\/(?!new$)[^/]+$/);
    await expect(page.getByRole('heading', { level: 3, name: 'Overview' })).toBeVisible();

    await page.getByRole('link', { name: 'New case' }).click();
    await expect(page).toHaveURL(/\/cases\/new$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Create case' })).toBeVisible();

    await page.getByRole('link', { name: 'Cases', exact: true }).click();
    await expect(page).toHaveURL(/\/cases$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Cases' })).toBeVisible();
  });
});

test.describe('CaseFlow error and loading states', () => {
  test('shows an error and keeps the edit form open when save returns 500', async ({ page }) => {
    await fillAndSubmitNewCase(page, 'E2E save failure case');
    // MSW's service worker handles requests, so page.route cannot see them.
    // Instead make the page's own PATCH calls ask the mock API to fail.
    await page.evaluate(() => {
      const original = window.fetch.bind(window);
      window.fetch = (input, init) => {
        if (init?.method === 'PATCH') {
          const url = new URL(typeof input === 'string' ? input : (input as Request).url, location.origin);
          url.searchParams.set('mock_fail', '500');
          return original(url.toString(), init);
        }
        return original(input, init);
      };
    });

    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editForm = page.getByRole('region', { name: 'Edit case' });
    await editForm.getByLabel('Title').fill('E2E title that will not save');
    await editForm.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'Injected server error' })).toBeVisible();
    await expect(editForm).toBeVisible();
    await expect(editForm.getByLabel('Title')).toHaveValue('E2E title that will not save');
    await expect(editForm.getByRole('button', { name: 'Save' })).toBeEnabled();
    await expect(page.getByRole('heading', { level: 2, name: 'E2E save failure case' })).toBeVisible();
  });

  test('shows a loading state while the case list is slow to load', async ({ page }) => {
    await page.goto('/cases?mock_delay=1500');
    await expect(page.getByText('Loading cases...')).toBeVisible();
    await expect(page.getByRole('table', { name: 'Cases' })).toHaveCount(0);

    await expect(page.getByRole('table', { name: 'Cases' })).toBeVisible();
    await expect(page.getByText('Loading cases...')).toHaveCount(0);
  });

  test('shows a not found message for a missing case', async ({ page }) => {
    await page.goto('/cases/c-does-not-exist');
    await expect(page.getByRole('alert').filter({ hasText: 'Case not found' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 3, name: 'Overview' })).toHaveCount(0);
  });
});
