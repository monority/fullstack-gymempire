import { expect, test } from '@playwright/test';

function seed() {
  localStorage.clear();
  localStorage.setItem('muscu-auth', JSON.stringify({ email: 'e2e@test.fr', name: 'E2E' }));
}

const dockState = (page: import('@playwright/test').Page) =>
  page.evaluate(() => ({
    path: location.pathname,
    active: [...document.querySelectorAll('.floating-dock__item.is-active')].map(
      (el) => (el as HTMLElement).dataset.dockTab
    ),
  }));

test('floating dock active state follows routes across SPA navigation', async ({ page }) => {
  await page.addInitScript(seed);
  await page.goto('/progression/records');

  await expect
    .poll(() => dockState(page))
    .toEqual({ path: '/progression/records', active: ['progress'] });

  await page.locator('.floating-dock a[href="/exercises"]').click();
  await expect.poll(() => dockState(page)).toEqual({ path: '/exercises', active: ['exercises'] });

  await page.locator('.floating-dock a[href="/"]').click();
  await expect.poll(() => dockState(page)).toEqual({ path: '/', active: ['workout'] });

  // Une sous-route de séance garde l'onglet Séance actif.
  await page.locator('[data-tools-toggle]').click();
  await page.locator('[data-tools-menu] a[href="/sessions"]').click();
  await expect.poll(() => dockState(page)).toEqual({ path: '/sessions', active: ['workout'] });

  // /calendar est rattaché à l'onglet Suivi.
  await page.goto('/calendar');
  await expect.poll(() => dockState(page)).toEqual({ path: '/calendar', active: ['progress'] });
});

test('top-chrome menu popover stays usable after client-side navigation', async ({ page }) => {
  await page.addInitScript(seed);
  await page.goto('/');

  await page.locator('[data-tools-toggle]').click();
  await expect(page.locator('[data-tools-menu]')).toBeVisible();
  await expect(page.locator('[data-tools-menu] a[href="/calendar"]')).toHaveCount(0);
  await expect(page.locator('[data-tools-menu] a[href="/progression/stats"]')).toHaveCount(0);
  await page.locator('[data-tools-menu] a[href="/sessions"]').click();
  await expect(page).toHaveURL(/\/sessions$/);
  await expect(page.locator('[data-tools-menu]')).toBeHidden();

  // Après transition SPA, le bouton menu doit toujours répondre.
  await page.locator('[data-tools-toggle]').click();
  await expect(page.locator('[data-tools-menu]')).toBeVisible();
  await page.locator('[data-tools-menu] a[href="/timer"]').click();
  await expect(page).toHaveURL(/\/timer$/);
  await expect(page.locator('[data-tools-menu]')).toBeHidden();
});

test('top-chrome quick rest sheet starts countdown and updates pill clock', async ({ page }) => {
  await page.addInitScript(seed);
  await page.goto('/');

  await page.locator('#global-timer-btn').click();
  await expect(page.locator('#timer-sheet')).toBeVisible();

  await page.locator('.quick-rest-sheet__preset', { hasText: '45s' }).click();
  await expect(page.locator('#global-timer-btn')).toHaveClass(/running/);
  await expect(page.locator('#pill-clock')).toHaveText(/00:4[345]/);

  await page.locator('.quick-rest-sheet__close').click();
  await expect(page.locator('#timer-sheet')).toBeHidden();
  await expect(page.locator('#global-timer-btn')).toHaveClass(/running/);

  // Le lien « Minuteur complet » mène directement à /timer.
  await page.locator('#global-timer-btn').click();
  await expect(page.locator('#timer-sheet')).toBeVisible();
  await page.locator('.quick-rest-sheet__footer-link').click();
  await expect(page).toHaveURL(/\/timer$/);
});

test('quick search backdrop closes dialog after ClientRouter SPA swap', async ({ page }) => {
  await page.addInitScript(seed);
  await page.goto('/');

  // Déclenche un swap ClientRouter vers /exercises.
  await page.locator('.floating-dock a[href="/exercises"]').click();
  await expect(page).toHaveURL(/\/exercises$/);

  await page.locator('[data-tools-toggle]').click();
  await page.locator('[data-quick-search-trigger]').click();
  const dlg = page.locator('#quick-search-dialog');
  await expect(dlg).toBeVisible();

  // Clic sur le backdrop (hors panneau) doit refermer le <dialog>.
  await page.mouse.click(8, 8);
  await expect(dlg).toBeHidden();
});

test('quick rest countdown persists across FloatingDock SPA navigation', async ({ page }) => {
  await page.addInitScript(seed);
  await page.goto('/');

  await page.locator('#global-timer-btn').click();
  await expect(page.locator('#timer-sheet')).toBeVisible();
  await page.locator('.quick-rest-sheet__preset', { hasText: '45s' }).click();
  await expect(page.locator('#global-timer-btn')).toHaveClass(/running/);
  await expect(page.locator('#pill-clock')).toHaveText(/00:4[345]/);
  await page.locator('.quick-rest-sheet__close').click();

  // Navigation SPA via FloatingDock vers /exercises.
  await page.locator('.floating-dock a[href="/exercises"]').click();
  await expect(page).toHaveURL(/\/exercises$/);

  await expect(page.locator('#global-timer-btn')).toHaveClass(/running/);
  await expect(page.locator('#pill-clock')).toHaveText(/00:[34]\d/);

  await page.locator('#global-timer-btn').click();
  await expect(page.locator('#timer-sheet')).toBeVisible();
  await expect(page.locator('.quick-rest-sheet__clock')).toHaveText(/00:[34]\d/);
});

test.describe('desktop shell', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('top-chrome wordmark does not overlap actions and dock shows 3 tabs', async ({ page }) => {
    await page.addInitScript(seed);
    await page.goto('/');

    const wordmark = page.locator('.top-chrome__wordmark');
    const actions = page.locator('.top-chrome__actions');
    const dock = page.locator('.floating-dock');

    await expect(wordmark).toBeVisible();
    await expect(actions).toBeVisible();
    await expect(dock).toBeVisible();
    await expect(dock.locator('.floating-dock__item')).toHaveCount(3);

    const wordmarkBox = await wordmark.boundingBox();
    const actionsBox = await actions.boundingBox();
    expect(wordmarkBox).not.toBeNull();
    expect(actionsBox).not.toBeNull();
    expect(actionsBox!.x).toBeGreaterThanOrEqual(wordmarkBox!.x + wordmarkBox!.width);
  });
});

test.describe('mobile floating dock', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('tracks the active route and never scrolls horizontally', async ({ page }) => {
    await page.addInitScript(seed);
    await page.goto('/');

    const dock = page.locator('.floating-dock');
    await expect(dock).toBeVisible();
    await expect(dock.locator('.floating-dock__item')).toHaveCount(3);
    await expect(dock.locator('.floating-dock__item.is-active')).toHaveAttribute(
      'data-dock-tab',
      'workout'
    );

    await dock.locator('a[href="/progression"]').click();
    await expect(page).toHaveURL(/\/progression$/);
    await expect(dock.locator('.floating-dock__item.is-active')).toHaveAttribute(
      'data-dock-tab',
      'progress'
    );

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
