import { expect, test } from '@playwright/test';

function seed() {
  localStorage.clear();
  localStorage.setItem('muscu-auth', JSON.stringify({ email: 'e2e@test.fr', name: 'E2E' }));
  localStorage.setItem(
    'muscu:exercises',
    JSON.stringify([
      {
        id: 'bench',
        name: 'Développé couché',
        muscle: 'Pectoraux',
        category: 'Barre',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'squat',
        name: 'Squat barre',
        muscle: 'Quadriceps',
        category: 'Barre',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  );
  localStorage.setItem(
    'muscu:sessions',
    JSON.stringify([
      {
        id: 'quick-e2e',
        name: 'Séance rapide E2E',
        date: '2026-11-25',
        status: 'planned',
        exercises: [
          {
            exerciseId: 'bench',
            name: 'Développé couché',
            muscle: 'Pectoraux',
            sets: [
              {
                exerciseId: 'bench',
                setNumber: 1,
                type: 'work',
                weight: 0,
                reps: 8,
                completed: false,
              },
              {
                exerciseId: 'bench',
                setNumber: 2,
                type: 'work',
                weight: 0,
                reps: 8,
                completed: false,
              },
            ],
          },
        ],
      },
      {
        id: 'historique-e2e',
        name: 'Historique',
        date: '2026-11-20',
        status: 'completed',
        exercises: [
          {
            exerciseId: 'bench',
            name: 'Développé couché',
            muscle: 'Pectoraux',
            sets: [
              {
                exerciseId: 'bench',
                setNumber: 1,
                type: 'work',
                weight: 75,
                reps: 10,
                completed: true,
              },
            ],
          },
        ],
      },
    ])
  );
}

test('focus session: source prefill, steppers, one-tap check and auto rest timer', async ({
  page,
}) => {
  await page.addInitScript(seed);
  await page.goto('/sessions/quick?source=quick-e2e');

  await expect(page.locator('.ex-head__title')).toHaveText('Développé couché');
  await expect(page.locator('.ex-head__sub')).toContainText('Dernier : 75 kg');
  await expect(page.locator('.set-item').first().locator('.metric-step__val b').first()).toHaveText(
    '75'
  );

  // Ajuster le poids (+2.5 kg) et les reps (+1).
  await page
    .locator('.set-item')
    .first()
    .getByRole('button', { name: 'Augmenter le poids' })
    .click();
  await expect(page.locator('.set-item').first().locator('.metric-step__val b').first()).toHaveText(
    '77.5'
  );

  // Valider la série déclenche la persistance et le QuickRestSheet.
  await page.locator('.set-item').first().locator('.check-btn').click();
  await expect(page.locator('.set-item').first()).toHaveClass(/is-done/);
  await expect(page.locator('#timer-sheet')).toBeVisible();
  await expect(page.locator('#global-timer-btn')).toHaveClass(/running/);
});

test('focus session: planned session runs in place without duplication and hides dock', async ({
  page,
}) => {
  await page.addInitScript(seed);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/sessions/quick?session=quick-e2e');

  // Focus mode masque la FloatingDock.
  await expect(page.locator('.floating-dock')).toHaveCount(0);
  await expect(page.locator('.focus-bar__counter')).toHaveText('1 / 1');

  await page.locator('.set-item').first().locator('.check-btn').click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const sessions = JSON.parse(localStorage.getItem('muscu:sessions') || '[]') as Array<{
          id: string;
          status: string;
          exercises: Array<{ sets: Array<{ completed: boolean }> }>;
        }>;
        const s = sessions.find((x) => x.id === 'quick-e2e' && x.status === 'in-progress');
        return s ? s.exercises[0].sets.filter((set) => set.completed).length : -1;
      })
    )
    .toBe(1);

  const ids = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('muscu:sessions') || '[]')
      .filter((s: { id: string }) => s.id === 'quick-e2e')
      .map((s: { id: string }) => s.id)
  );
  expect(ids).toEqual(['quick-e2e']);

  // Fermer la sheet de repos puis terminer la séance.
  await page.locator('.quick-rest-sheet__close').click();
  await page.locator('.focus-footer .focus-nav-next').click();
  await expect(page.locator('.finish-view')).toBeVisible();
  await expect(page.locator('.finish-view__detail')).toHaveAttribute(
    'href',
    '/sessions/detail?id=quick-e2e'
  );
});

test('focus session: free session opens picker and lets user add exercise and finish', async ({
  page,
}) => {
  await page.addInitScript(seed);
  await page.goto('/sessions/quick');

  await expect(page.locator('.quick-picker')).toBeVisible();
  await expect(page.locator('.quick-picker__title')).toHaveText('Séance libre');
  await expect(page.locator('a.yt-card[href="#"]')).toHaveCount(0);

  await page.locator('.quick-picker__search').fill('Squat barre');
  await expect(page.locator('.quick-picker__item')).toHaveCount(1);
  await page.locator('.quick-picker__item').first().click();

  await expect(page.locator('.quick-picker')).toBeHidden();
  await expect(page.locator('.ex-head__title')).toHaveText('Squat barre');
  await expect(page.locator('.set-item')).toHaveCount(3);

  await page.locator('.add-set-btn').click();
  await expect(page.locator('.set-item')).toHaveCount(4);

  await page.locator('.set-remove-btn').last().click();
  await expect(page.locator('.set-item')).toHaveCount(3);

  await page.locator('.focus-footer .focus-nav-next').click();
  await expect(page.locator('.finish-view')).toBeVisible();
});

test('focus session: hides detail link in Demo Mode when session is not persisted', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByRole('button', { name: /Demo account|Compte démo/i }).click();
  await page.waitForURL('**/');

  await page.goto('/sessions/quick');
  await expect(page.locator('.quick-picker')).toBeVisible();
  await page.locator('.quick-picker__item').first().click();
  await expect(page.locator('.quick-picker')).toBeHidden();

  await page.locator('.focus-footer .focus-nav-next').click();
  await expect(page.locator('.finish-view')).toBeVisible();
  await expect(page.locator('.finish-view__detail')).toBeHidden();
});
