import { test as base, expect, type Page } from '@playwright/test';

// MSW runs in the browser, so the reset must be a fetch made from the page itself.
export const test = base.extend<{ createCase: (title: string) => Promise<void> }>({
  page: async ({ page }, use) => {
    await page.goto('/');
    await expect
      .poll(() => page.evaluate(async () => (await fetch('/api/test/reset', { method: 'POST' })).status))
      .toBe(204);
    await use(page);
  },

  // Creates a case through the UI and leaves the page on its detail view.
  createCase: async ({ page }, use) => {
    await use(async (title) => {
      // Vite's dev server can fully reload the page the first time a lazy route loads
      // (dependency re-optimization), wiping the form mid-fill. Retry the whole flow;
      // a retry only happens when no case was created (URL never left /cases/new).
      await expect(async () => {
        await page.goto('/cases/new');
        await page.getByLabel('Title').fill(title);
        await page.getByLabel('Description').fill('Created by Playwright');
        await page.getByLabel('Customer').selectOption({ label: 'Northwind Health (cust-1)' });
        await expect(page.getByLabel('Title')).toHaveValue(title, { timeout: 1000 });
        await page.getByRole('button', { name: 'Create case' }).click();
        await expect(page).toHaveURL(/\/cases\/(?!new$)[^/]+$/, { timeout: 3000 });
      }).toPass({ timeout: 20_000 });
      await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
    });
  },
});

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

// For specs that stub the network with page.route. It does not load the app or reset MSW,
// because MSW is switched off before the first navigation.
export const mockedTest = base.extend({
  page: async ({ page }, use) => {
    try {
      await disableMsw(page);
      await use(page);
    } finally {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  },
});

export { expect };
