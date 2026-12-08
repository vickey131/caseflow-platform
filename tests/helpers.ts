import type { Page } from '@playwright/test';

export const casesTable = (page: Page) => page.getByRole('table', { name: 'Cases' });

export const validationAlert = (page: Page) => page.getByRole('alert').filter({ hasText: 'Validation failed' });

export async function goToCases(page: Page) {
  await page.getByRole('link', { name: 'Cases', exact: true }).click();
}

export async function goToNewCase(page: Page) {
  await page.getByRole('link', { name: 'New case' }).click();
}

// Opens the edit form on a case detail page and returns it so callers can fill and save.
export async function openEditForm(page: Page) {
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  return page.getByRole('region', { name: 'Edit case' });
}
