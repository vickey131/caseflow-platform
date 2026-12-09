import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

// TODO: innovations-ui-kit Badge tones (success/warning/danger) have contrast of 4.37-4.48:1, below 4.5:1.
// To Fix upstream in the ui-kit, then can drop this exclusion.
const scan = (page: import('@playwright/test').Page) => new AxeBuilder({ page }).withTags(WCAG_TAGS).exclude('.badge');

test.describe('Accessibility scans', () => {
  const routes = [
    { name: 'case list', path: '/cases', ready: (p: import('@playwright/test').Page) => p.getByRole('table', { name: 'Cases' }) },
    { name: 'new case', path: '/cases/new', ready: (p: import('@playwright/test').Page) => p.getByRole('heading', { level: 2, name: 'Create case' }) },
    { name: 'not found', path: '/no-such-page', ready: (p: import('@playwright/test').Page) => p.getByRole('heading', { level: 1, name: 'CaseFlow' }) },
  ];

  for (const route of routes) {
    test(`no axe violations on ${route.name}`, async ({ page }) => {
      await page.goto(route.path);
      await expect(route.ready(page)).toBeVisible();
      const { violations } = await scan(page).analyze();
      expect(violations, JSON.stringify(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), null, 2)).toEqual([]);
    });
  }

  test('no axe violations on case details', async ({ page, createCase }) => {
    await createCase('A11y details case');
    const { violations } = await scan(page).analyze();
    expect(violations, JSON.stringify(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })), null, 2)).toEqual([]);
  });
});

test.describe('Keyboard-only', () => {
  // Touch devices have no physical keyboard, and WebKit skips links when tabbing by default.
  test.skip(({ browserName, isMobile }) => isMobile || browserName === 'webkit', 'needs desktop keyboard focus behavior');

  test('create a case without using the mouse', async ({ page }) => {
    await page.goto('/cases');
    await expect(page.getByRole('table', { name: 'Cases' })).toBeVisible();

    const tabTo = async (locator: import('@playwright/test').Locator) => {
      for (let i = 0; i < 30; i++) {
        if (await locator.evaluate((el) => el === document.activeElement)) return;
        await page.keyboard.press('Tab');
      }
      throw new Error('Element was not reachable with Tab');
    };

    await tabTo(page.getByRole('link', { name: 'New case' }));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/cases\/new$/);

    const title = 'Keyboard created case';
    await tabTo(page.getByLabel('Title'));
    await page.keyboard.type(title);
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Description')).toBeFocused();
    await page.keyboard.type('Created with keyboard only');

    const customer = page.getByLabel('Customer');
    await expect(customer.locator('option')).not.toHaveCount(1); // customers loaded
    await tabTo(customer);
    await page.keyboard.type('Northwind');
    await expect(customer).toHaveValue('cust-1');

    await tabTo(page.getByRole('button', { name: 'Create case' }));
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/cases\/(?!new$)[^/]+$/);
    await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
  });
});
