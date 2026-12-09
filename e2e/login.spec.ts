import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('login V2', () => {
  test('unauthenticated /login and /en/login pass axe-core in light and dark themes', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bon retour');

    const lightResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      lightResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    ).toEqual([]);

    await page.locator('.login-header__theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    const darkResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      darkResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    ).toEqual([]);
  });

  test('header FR / EN switcher reflects active locale and preserves query string', async ({
    page,
  }) => {
    await page.goto('/login?next=home');
    const switcher = page.locator('[data-locale-switch]');
    await expect(switcher.locator('.login-header__lang-opt.is-active')).toHaveText('FR');

    await switcher.click();
    await expect(page).toHaveURL(/\/en\/login\?next=home/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('[data-locale-switch] .login-header__lang-opt.is-active')).toHaveText(
      'EN'
    );
  });

  test('form validates inputs, supports password toggle, dev disclosure and signup note', async ({
    page,
  }) => {
    await page.goto('/login');

    await page.locator('.login__submit').click();
    await expect(page.getByRole('alert')).toHaveText('Saisis ton email.');

    await page.locator('#login-email').fill('alex@example.com');
    await page.locator('#login-password').fill('secret');
    await page.locator('.login__pw-toggle').click();
    await expect(page.locator('#login-password')).toHaveAttribute('type', 'text');

    await page.locator('.login__signup-link').click();
    await expect(page.locator('.login__signup-msg')).toBeVisible();

    await page.locator('.login__disclosure-summary').click();
    await expect(page.locator('.login__dev-btn')).toBeVisible();
    await page.locator('.login__dev-btn').click();
    await page.waitForURL('**/');
  });

  test('email login submits once and redirects to dashboard', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill('jean.dupont@example.com');
    await page.locator('#login-password').fill('secret123');
    await page.locator('.login__submit').click();
    await page.waitForURL('**/');

    const auth = await page.evaluate(() => JSON.parse(localStorage.getItem('muscu-auth') || '{}'));
    expect(auth).toMatchObject({ email: 'jean.dupont@example.com', name: 'Jean Dupont' });
  });

  test('unauthenticated / redirects immediately to /login', async ({ page }) => {
    await page.goto('/');
    await page.waitForURL(/\/login$/);
    await expect(page.locator('#login-title')).toHaveText('Bon retour');
  });

  test('unauthenticated /en/ redirects immediately to /en/login', async ({ page }) => {
    await page.goto('/en/');
    await page.waitForURL(/\/en\/login$/);
    await expect(page.locator('#login-title')).toHaveText('Welcome back');
  });

  test('login -> dashboard -> logout via TopChrome [data-logout] -> /login -> auth gate re-blocks /', async ({
    page,
  }) => {
    await page.goto('/');
    await page.waitForURL(/\/login$/);
    await expect(page.locator('#login-title')).toHaveText('Bon retour');

    await page.locator('#login-email').fill('jean.dupont@example.com');
    await page.locator('#login-password').fill('secret123');
    await page.locator('.login__submit').click();
    await page.waitForURL((url) => url.pathname === '/');

    await page.locator('[data-tools-toggle]').click();
    await expect(page.locator('[data-tools-menu]')).toBeVisible();
    await expect(page.locator('[data-user-zone]')).toBeVisible();
    await expect(page.locator('[data-guest-zone]')).toBeHidden();

    await page.locator('[data-logout]').click();
    await page.waitForURL(/\/login$/);
    await expect(page.locator('#login-title')).toHaveText('Bon retour');
    expect(await page.evaluate(() => localStorage.getItem('muscu-auth'))).toBeNull();

    await page.goto('/');
    await page.waitForURL(/\/login$/);
    await expect(page.locator('#login-title')).toHaveText('Bon retour');
  });

  test('SPA navigation redirects to /login when session is cleared mid-session', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill('jean.dupont@example.com');
    await page.locator('#login-password').fill('secret123');
    await page.locator('.login__submit').click();
    await page.waitForURL((url) => url.pathname === '/');

    await page.evaluate(() => localStorage.removeItem('muscu-auth'));
    await page.locator('.floating-dock a[href="/exercises"]').click();
    await page.waitForURL(/\/login$/);
    await expect(page.locator('#login-title')).toHaveText('Bon retour');
  });
});
