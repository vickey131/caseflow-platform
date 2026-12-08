import { test as base, expect } from '@playwright/test';

// MSW runs in the browser, so the reset must be a fetch made from the page itself.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.goto('/');
    await expect
      .poll(() => page.evaluate(async () => (await fetch('/api/test/reset', { method: 'POST' })).status))
      .toBe(204);
    await use(page);
  },
});

export { expect };
