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
});
