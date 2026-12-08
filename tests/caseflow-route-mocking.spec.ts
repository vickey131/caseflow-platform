import type { Page } from '@playwright/test';
import { test, expect } from '@playwright/test';

// The app starts an MSW service worker, which answers /api/* before Playwright can see the request.
// So page.route first replaces the MSW module with a no-op worker, and the app then talks to the
// network, where page.route can fulfill /api/cases itself.
async function disableMsw(page: Page) {
  await page.route('**/src/mocks/browser.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: 'export const worker = { start: async () => {} };',
    }),
  );
}

const customer = { id: 'cust-1', name: 'Northwind Health', email: 'it@northwind.example' };

function caseDto(n: number, title: string) {
  return {
    id: `c-${n}`,
    reference: `CF-${n}`,
    title,
    description: 'Stubbed by page.route',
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

test.describe('CaseFlow with page.route', () => {
  test('renders cases from a stubbed /api/cases response', async ({ page }) => {
    await disableMsw(page);

    let requestedUrl = '';
    await page.route('**/api/cases?*', (route) => {
      requestedUrl = route.request().url();
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [caseDto(9001, 'Stubbed case alpha'), caseDto(9002, 'Stubbed case beta')],
          page: 1,
          page_size: 20,
          total: 2,
        }),
      });
    });

    await page.goto('/cases');

    const table = page.getByRole('table', { name: 'Cases' });
    await expect(table.getByRole('link', { name: 'CF-9001' })).toBeVisible();
    await expect(table.getByRole('link', { name: 'CF-9002' })).toBeVisible();
    await expect(table.getByText('Stubbed case alpha')).toBeVisible();
    await expect(page.getByText('Showing 1-2 of 2 cases')).toBeVisible();
    expect(requestedUrl).toContain('page_size=20');
  });

  test('shows an error, then recovers when Retry succeeds', async ({ page }) => {
    await disableMsw(page);

    // A flag, not a call count: StrictMode runs the load effect twice in dev.
    let failing = true;
    await page.route('**/api/cases?*', (route) => {
      if (failing) {
        return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [caseDto(9003, 'Recovered case')], page: 1, page_size: 20, total: 1 }),
      });
    });

    await page.goto('/cases');
    await expect(page.getByRole('alert').filter({ hasText: 'Failed to load cases (500)' })).toBeVisible();

    failing = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('link', { name: 'CF-9003' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
