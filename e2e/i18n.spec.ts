import { expect, test } from '@playwright/test';

test.describe('i18n bout en bout', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('muscu-auth', JSON.stringify({ email: 'e2e@test.fr', name: 'E2E' }));
      localStorage.setItem(
        'muscu:exercises',
        JSON.stringify([
          { id: 'e1', name: 'Squat barre', muscle: 'Quadriceps', category: 'Barre' },
          { id: 'e2', name: 'Développé couché barre', muscle: 'Pectoraux', category: 'Barre' },
          { id: 'e3', name: 'Développé couché haltères', muscle: 'Pectoraux', category: 'Haltère' },
          { id: 'e4', name: 'Soulevé de terre barre', muscle: 'Dos', category: 'Barre' },
          { id: 'e5', name: 'Rowing barre', muscle: 'Dos', category: 'Barre' },
        ])
      );
    });
  });

  test('les pages FR et EN sont dans la bonne langue', async ({ page }) => {
    await page.goto('/calculator');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Calculateur');

    await page.goto('/en/calculator');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Plate calculator');

    await page.goto('/exercises/history?id=e1');
    await expect(page.locator('.page-header__title')).toContainText('Historique');

    await page.goto('/en/exercises/history?id=e1');
    await expect(page.locator('.page-header__title')).toContainText('Exercise history');
  });

  test('le store i18n traduit les données stockées en EN', async ({ page }) => {
    await page.goto('/en/exercises');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    const translated = await page.evaluate(() => {
      const store = window.Alpine?.store('i18n') as
        { trExercise(name: string): string; trMuscle(name: string): string } | undefined;
      return store ? [store.trExercise('Squat barre'), store.trMuscle('Quadriceps')] : null;
    });
    expect(translated).toEqual(['Barbell Squat', 'Quadriceps']);
  });

  test('le sélecteur de langue FR / EN effectue un aller-retour complet avec conservation du chemin', async ({
    page,
  }) => {
    await page.goto('/sessions?source=e2e');
    await page.locator('[data-tools-toggle]').click();
    const switcherFr = page.locator('[data-locale-switch]');
    await expect(switcherFr).toContainText('FR');
    await expect(switcherFr).toContainText('EN');
    await expect(switcherFr.locator('.top-chrome__lang-opt.is-active')).toHaveText('FR');

    await switcherFr.click();
    await expect(page).toHaveURL(/\/en\/sessions\?source=e2e/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.waitForFunction(() =>
      Boolean(
        (document.querySelector('[data-tools-menu]') as { _x_dataStack?: unknown } | null)
          ?._x_dataStack
      )
    );

    await page.locator('[data-tools-toggle]').click();
    const switcherEn = page.locator('[data-locale-switch]');
    await expect(switcherEn).toBeVisible();
    await expect(switcherEn.locator('.top-chrome__lang-opt.is-active')).toHaveText('EN');
    await switcherEn.click();
    await expect(page).toHaveURL(/\/sessions\?source=e2e/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });

  test('/en/sessions/create traduit les templates sans ID brut et recherche en anglais', async ({
    page,
  }) => {
    await page.goto('/en/sessions/create');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await page
      .getByRole('button', { name: /Add exercise/i })
      .first()
      .click();
    const dialog = page.locator('#ses-picker-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Chest, shoulders and triceps');
    await expect(dialog).toContainText('Bro Split — Chest');
    await expect(dialog).not.toContainText(/ppl-push|bro-split-|upper-lower-/);

    const searchInput = dialog.locator('input[type="search"]');
    await searchInput.fill('bench');
    await expect(dialog).toContainText('Barbell Bench Press');
    await expect(dialog).toContainText('Dumbbell Bench Press');
  });

  test('/en/exercises traduit les exercices dans le DOM et filtre en anglais', async ({ page }) => {
    await page.goto('/en/exercises');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    const list = page.locator('#ex-list');
    await expect(list).toContainText('Barbell Squat');
    await expect(list).toContainText('Barbell Bench Press');

    await page.locator('#ex-search').fill('bench');
    await expect(list).toContainText('Barbell Bench Press');
    await expect(list).not.toContainText('Barbell Squat');
  });

  test('/en/login ne contient aucune chaîne française en dur', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.removeItem('muscu-auth');
    });
    await page.goto('/en/login');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    const mainText = await page.locator('main').innerText();
    expect(mainText).not.toMatch(/\bou\b/i);
    expect(mainText).not.toMatch(/\bdémo\b/i);
    expect(mainText).toContain('Try demo account');
    await expect(page.locator('#login-email')).toHaveAttribute('placeholder', 'you@example.com');
  });

  test('/en/, /en/progression et /en/settings conservent le préfixe /en au clic', async ({
    page,
  }) => {
    await page.goto('/en/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.locator('nav a[href="/en/progression"]').first().click();
    await expect(page).toHaveURL(/\/en\/progression/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await page.goto('/en/settings');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Settings');
  });

  test('le timer pop-out EN est accessible et en anglais', async ({ page }) => {
    await page.goto('/en/timer/pop');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('#tw-mount')).toHaveAttribute('data-locale', 'en');
  });
});
