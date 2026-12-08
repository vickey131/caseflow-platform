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
