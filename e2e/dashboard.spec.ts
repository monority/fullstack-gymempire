import { expect, test } from '@playwright/test';

function seedTodayAndHistory() {
  return (dateKey: string) => {
    localStorage.clear();
    localStorage.setItem('muscu-auth', JSON.stringify({ email: 'e2e@test.fr', name: 'E2E' }));
    localStorage.setItem(
      'muscu:exercises',
      JSON.stringify([
        {
          id: 'e1',
          name: 'Développé couché barre',
          muscle: 'Pectoraux',
          category: 'Barre',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ])
    );
    localStorage.setItem(
      'muscu:sessions',
      JSON.stringify([
        {
          id: 's-planned',
          name: 'Séance Push',
          date: dateKey,
          status: 'planned',
          exercises: [
            {
              exerciseId: 'e1',
              name: 'Développé couché barre',
              muscle: 'Pectoraux',
              sets: [
                {
                  exerciseId: 'e1',
                  setNumber: 1,
                  type: 'work',
                  weight: 80,
                  reps: 8,
                  completed: false,
                },
              ],
            },
          ],
        },
        {
          id: 's-done',
          name: 'Séance Pull',
          date: dateKey,
          status: 'completed',
          duration: 2700,
          exercises: [
            {
              exerciseId: 'e1',
              name: 'Développé couché barre',
              muscle: 'Pectoraux',
              sets: [
                {
                  exerciseId: 'e1',
                  setNumber: 1,
                  type: 'work',
                  weight: 70,
                  reps: 10,
                  completed: true,
                },
              ],
            },
          ],
        },
      ])
    );
  };
}

for (const [locale, base, expectedCta, expectedExName] of [
  ['fr', '/', '/sessions/quick?source=s-planned', 'Développé couché barre'],
  ['en', '/en/', '/en/sessions/quick?source=s-planned', 'Barbell Bench Press'],
] as const) {
  test(`today view ${locale}: renders selected session hero, exercise preview and CTA`, async ({
    page,
  }) => {
    const today = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    const key = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;

    await page.addInitScript(seedTodayAndHistory(), key);
    await page.goto(base);

    await expect(page.locator('.today-hero__title')).toHaveText('Séance Push');
    await expect(page.locator('.today-hero__meta')).toContainText('min');
    await expect(page.locator('.today-hero__cta')).toHaveAttribute('href', expectedCta);

    // Ouvrir l'accordéon des exercices.
    const exerciseDisclosure = page.locator('.today-disclosure').first();
    await exerciseDisclosure.locator('summary').click();
    await expect(exerciseDisclosure.locator('.today-ex-list__name').first()).toHaveText(
      expectedExName
    );
    await expect(exerciseDisclosure.locator('.today-ex-list__meta').first()).toContainText('80 kg');
  });
}

test('today view: switching session updates hero, CTA and free mode', async ({ page }) => {
  const today = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const key = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;

  await page.addInitScript(seedTodayAndHistory(), key);
  await page.goto('/');

  const switcher = page.locator('.today-disclosure').nth(1);
  await switcher.locator('summary').click();
  await switcher.locator('.today-alt-list__row', { hasText: 'Séance Pull' }).click();

  await expect(page.locator('.today-hero__title')).toHaveText('Séance Pull');
  await expect(page.locator('.today-hero__cta')).toHaveAttribute(
    'href',
    '/sessions/quick?source=s-done'
  );

  await switcher.locator('summary').click();
  await switcher.locator('.today-alt-list__row', { hasText: 'Séance libre' }).click();
  await expect(page.locator('.today-hero__title')).toHaveText('Séance libre');
  await expect(page.locator('.today-hero__cta')).toHaveAttribute('href', '/sessions/quick');
});

test('today view: exercise weights follow the lbs setting', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('muscu-auth', JSON.stringify({ email: 'e2e@test.fr', name: 'E2E' }));
    localStorage.setItem('muscu-settings', JSON.stringify({ unit: 'lbs' }));
    localStorage.setItem(
      'muscu:sessions',
      JSON.stringify([
        {
          id: 'lbs-1',
          name: 'Séance lbs',
          date: '2026-11-26',
          status: 'completed',
          exercises: [
            {
              exerciseId: 'e1',
              name: 'Développé couché',
              muscle: 'Pectoraux',
              sets: [
                {
                  exerciseId: 'e1',
                  setNumber: 1,
                  type: 'work',
                  weight: 100,
                  reps: 10,
                  completed: true,
                },
              ],
            },
          ],
        },
      ])
    );
  });

  await page.goto('/');
  await page.locator('.today-disclosure').first().locator('summary').click();
  await expect(page.locator('.today-ex-list__meta').first()).toContainText('lbs');
});

test('today view: quiet rows show weekly dots, daily coach tip and last session', async ({
  page,
}) => {
  const today = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const key = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;

  await page.addInitScript(seedTodayAndHistory(), key);
  await page.goto('/');

  await expect(page.locator('.today-quiet__dot')).toHaveCount(3);
  await expect(page.locator('.today-quiet__dot.is-done')).toHaveCount(1);
  await expect(page.locator('.today-quiet__value')).toContainText('1 / 3');
  await expect(page.locator('.today-quiet__tip strong')).not.toBeEmpty();
  await expect(page.locator('.today-quiet__muted')).toContainText('Séance Pull');
  await expect(page.locator('.today-quiet__muted')).toContainText('aujourd’hui');

  const size = await page
    .locator('.today-hero__title')
    .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThan(30);
});

test('progression: ProgressView displays metrics, 7-day strip, and opens session detail', async ({
  page,
}) => {
  const today = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const key = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;

  await page.addInitScript((date) => {
    localStorage.clear();
    localStorage.setItem('muscu-auth', JSON.stringify({ email: 'e2e@test.fr', name: 'E2E' }));
    localStorage.setItem(
      'muscu:sessions',
      JSON.stringify([
        {
          id: 's1',
          name: 'Push',
          date,
          status: 'completed',
          duration: 3000,
          exercises: [
            {
              exerciseId: 'e1',
              name: 'Développé couché',
              muscle: 'Pectoraux',
              sets: [
                {
                  exerciseId: 'e1',
                  setNumber: 1,
                  type: 'work',
                  weight: 80,
                  reps: 8,
                  completed: true,
                },
              ],
            },
          ],
        },
      ])
    );
  }, key);

  await page.goto('/progression');
  await expect(page.locator('.prog-metrics__val').nth(0)).toHaveText('1 / 3');
  await expect(page.locator('.prog-metrics__val').nth(1)).toContainText('1');
  await expect(page.locator('.prog-metrics__val').nth(2)).toHaveText('1');
  await expect(page.locator('.prog-day')).toHaveCount(7);
  await expect(page.locator('.prog-day.is-done')).toHaveCount(1);

  const row = page.locator('.prog-hist-row').first();
  await expect(row).toHaveAttribute('href', '/sessions/detail?id=s1');
  await row.click();
  await expect(page).toHaveURL(/\/sessions\/detail\?id=s1$/);
});
