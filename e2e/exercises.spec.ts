import { expect, test } from '@playwright/test';

function seed() {
  localStorage.clear();
  localStorage.setItem('muscu-auth', JSON.stringify({ email: 'e2e@test.fr', name: 'E2E' }));
}

test('exercises view: filters by search and muscle pill and opens details', async ({ page }) => {
  await page.addInitScript(seed);
  await page.goto('/exercises');

  const initialCount = await page.locator('.ex-row').count();
  expect(initialCount).toBeGreaterThan(2);

  await page.locator('.f-pill', { hasText: 'Quadriceps' }).click();
  const quadCount = await page.locator('.ex-row').count();
  expect(quadCount).toBeGreaterThan(0);
  expect(quadCount).toBeLessThan(initialCount);

  await page.locator('.f-pill', { hasText: 'Tous' }).click();
  await page.locator('#ex-search').fill('Développé couché barre');
  await expect(page.locator('.ex-row')).toHaveCount(1);
  await expect(page.locator('.ex-row__title').first()).toHaveText('Développé couché barre');

  const row = page.locator('.ex-row').first();
  await row.locator('summary').click();
  await expect(row.locator('.ex-action').first()).toHaveAttribute(
    'href',
    /\/exercises\/history\?id=/
  );
  const trendsLink = row.locator('.ex-action').nth(1);
  await expect(trendsLink).toHaveAttribute('href', /\/exercises\/trends\?id=/);
  const trendsHref = await trendsLink.getAttribute('href');
  const expectedId = new URL(trendsHref!, 'http://localhost').searchParams.get('id')!;
  await expect(row.locator('.ex-actions__custom')).toBeHidden();

  // Le lien Tendance ouvre /exercises/trends?id=<id> avec le <select> synchronisé.
  await trendsLink.click();
  await expect(page).toHaveURL(new RegExp(`/exercises/trends\\?id=${expectedId}$`));
  await expect(page.locator('#trend-exercise')).toHaveValue(expectedId);
  await expect(page.locator('#trend-exercise option:checked')).toHaveText('Développé couché barre');
});

test('exercises view: creates a custom exercise with edit and delete actions', async ({ page }) => {
  await page.addInitScript(seed);
  await page.goto('/exercises');

  const initialCount = await page.locator('.ex-row').count();

  await page.locator('.lib-add-btn').first().click();
  await expect(page.locator('#exo-form-dialog')).toBeVisible();

  await page.locator('#exo-name').fill('Curl Zottman E2E');
  await page.locator('#exo-muscle').selectOption('Pectoraux');
  await page.locator('#exo-category').selectOption('Haltère');
  await page.locator('#exo-form-dialog button[type="submit"]').click();

  await expect(page.locator('#exo-form-dialog')).toBeHidden();
  await expect(page.locator('.ex-row')).toHaveCount(initialCount + 1);

  const customRow = page.locator('.ex-row', { hasText: 'Curl Zottman E2E' });
  await customRow.locator('summary').click();
  await expect(customRow.locator('.ex-actions__custom')).toBeVisible();

  await customRow.locator('.ex-action--danger').click();
  await expect(page.locator('#exo-delete-dialog')).toBeVisible();
  await page.locator('#exo-delete-dialog').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.locator('.ex-row')).toHaveCount(initialCount);
});
