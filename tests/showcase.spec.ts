import { test, expect } from '@playwright/test';
import type { Project } from '../src/core/types';

test('opening the comprehensive example twice preserves edits and stores only one sample', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore an example project' }).click();
  await expect(page.getByRole('heading', { name: 'Cedar Ridge · Lot 07' })).toBeVisible();
  await expect(page.locator('[data-annotation-id]')).toHaveCount(7);
  await page.getByRole('button', { name: /^Features/ }).click();
  await page.getByRole('button', { name: /^FFE Spot/ }).click();
  await page.getByLabel('Elevation', { exact: true }).fill('106.875');
  await page.getByLabel('Elevation', { exact: true }).press('Tab');
  const library = (): Promise<Project[]> =>
    page.evaluate(() => JSON.parse(localStorage.getItem('lotgrade.projects.v1') ?? '[]'));
  await expect
    .poll(async () => (await library())[0].entities.find((e) => e.id === 'ffe')!.points[0].z)
    .toBe(106.875);
  await page.getByRole('button', { name: 'Back to projects' }).click();
  await page.getByRole('button', { name: 'Explore an example project' }).click();
  expect(await library()).toHaveLength(1);
  expect((await library())[0].entities.find((e) => e.id === 'ffe')!.points[0].z).toBe(106.875);
  await page.reload();
  await page.getByRole('button', { name: 'Explore an example project' }).click();
  expect(await library()).toHaveLength(1);
  expect((await library())[0].entities.find((e) => e.id === 'ffe')!.points[0].z).toBe(106.875);
});
