import { mockedTest as test, expect } from './fixtures';
import { casesTable } from './helpers';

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

const listBody = (...items: ReturnType<typeof caseDto>[]) =>
  JSON.stringify({ items, page: 1, page_size: 20, total: items.length });

const json = { contentType: 'application/json' };
const errorAlert = (page: import('@playwright/test').Page) => page.getByRole('alert');

test.describe('CaseFlow resilience', () => {
  test('recovers after the network connection drops', async ({ page }) => {
    let offline = true;
    await page.route('**/api/cases?*', (route) =>
      offline ? route.abort('connectionfailed') : route.fulfill({ ...json, body: listBody(caseDto(9101, 'Back online')) }),
    );

    await page.goto('/cases');
    await expect(errorAlert(page)).toBeVisible();
    await expect(casesTable(page)).toHaveCount(0);

    offline = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('link', { name: 'CF-9101' })).toBeVisible();
    await expect(errorAlert(page)).toHaveCount(0);
  });

  test('shows an error for a malformed JSON body and recovers on Retry', async ({ page }) => {
    let broken = true;
    await page.route('**/api/cases?*', (route) =>
      broken
        ? route.fulfill({ ...json, body: '{"items": [' })
        : route.fulfill({ ...json, body: listBody(caseDto(9102, 'Valid again')) }),
    );

    await page.goto('/cases');
    await expect(errorAlert(page)).toBeVisible();

    broken = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('link', { name: 'CF-9102' })).toBeVisible();
  });

  test('rejects a response with the wrong shape', async ({ page }) => {
    await page.route('**/api/cases?*', (route) => route.fulfill({ ...json, body: JSON.stringify({ items: 'nope' }) }));

    await page.goto('/cases');
    await expect(errorAlert(page).filter({ hasText: 'Invalid cases response' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(casesTable(page)).toHaveCount(0);
  });

  test('shows a loading state during a slow response, then renders the data', async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/cases?*', async (route) => {
      await gate;
      await route.fulfill({ ...json, body: listBody(caseDto(9103, 'Slow case')) });
    });

    await page.goto('/cases');
    await expect(page.getByText('Loading cases...')).toBeVisible();
    await expect(casesTable(page)).toHaveCount(0);

    release();
    await expect(page.getByRole('link', { name: 'CF-9103' })).toBeVisible();
    await expect(page.getByText('Loading cases...')).toHaveCount(0);
  });

  test('a slow stale response never overwrites a newer filtered result', async ({ page }) => {
    let releaseStale!: () => void;
    const staleGate = new Promise<void>((resolve) => (releaseStale = resolve));
    let staleSettled!: () => void;
    const staleDone = new Promise<void>((resolve) => (staleSettled = resolve));
    await page.route('**/api/cases?*', async (route) => {
      if (route.request().url().includes('status=new')) {
        return route.fulfill({ ...json, body: listBody(caseDto(9105, 'Fresh filtered')) });
      }
      await staleGate;
      // The app aborts this request when the filter changes, so fulfilling may fail; that is expected.
      await route.fulfill({ ...json, body: listBody(caseDto(9104, 'Stale unfiltered')) }).catch(() => {});
      staleSettled();
    });

    await page.goto('/cases');
    await page.getByLabel('Status').selectOption('new');
    await expect(page.getByRole('link', { name: 'CF-9105' })).toBeVisible();

    releaseStale();
    // Wait until the stale response has actually been delivered (or aborted), then flush a
    // render frame so any wrong overwrite would be visible before we assert.
    await staleDone;
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));
    await expect(page.getByRole('link', { name: 'CF-9105' })).toBeVisible();
    await expect(page.getByText('Stale unfiltered')).toHaveCount(0);
  });
});
