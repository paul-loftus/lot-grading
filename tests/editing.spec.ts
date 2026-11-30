import { test, expect, type Page } from '@playwright/test';
import { createProject } from '../src/core/project';
import type { Project } from '../src/core/types';

function fixture(): Project {
  const project = createProject('Editing test');
  project.schemaVersion = 2;
  project.view = { centerX: 90, centerY: 80, scale: 3 };
  project.entities = [
    {
      id: 'line',
      name: 'Driveway',
      kind: 'polyline',
      layer: 'FG',
      closed: false,
      points: [
        { x: 20, y: 20, z: 100 },
        { x: 120, y: 20, z: 102 },
        { x: 160, y: 20, z: 101 },
      ],
    },
    {
      id: 'lot',
      name: 'Curved lot',
      kind: 'boundary',
      layer: 'LOT',
      closed: true,
      points: [
        { x: 40, y: 70, z: 100 },
        { x: 100, y: 70, z: 100 },
        { x: 100, y: 110, z: 100 },
        { x: 40, y: 110, z: 100 },
      ],
      bulges: [0, 1, 0, 1],
    },
    {
      id: 'spot',
      name: 'Benchmark',
      kind: 'point',
      layer: 'CONTROL',
      closed: false,
      points: [{ x: 160, y: 140, z: 105.125 }],
    },
  ];
  return project;
}
async function setup(page: Page, project = fixture()) {
  await page.addInitScript(
    (p) => localStorage.setItem('lotgrade.projects.v1', JSON.stringify([p])),
    project,
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Open Editing test', exact: true }).click();
  return project;
}
const current = (page: Page): Promise<Project> =>
  page.evaluate(() => JSON.parse(localStorage.getItem('lotgrade.projects.v1')!)[0]);
async function select(page: Page, name: string, shift = false) {
  await page.getByRole('button', { name: /^Features/ }).click();
  await page
    .getByRole('button', { name: new RegExp('^' + name) })
    .click({ modifiers: shift ? ['Shift'] : [] });
}
async function at(page: Page, x: number, y: number) {
  const project = await current(page),
    box = (await page.getByTestId('drawing-canvas').boundingBox())!;
  return {
    x: box.x + box.width / 2 + (x - project.view.centerX) * project.view.scale,
    y: box.y + box.height / 2 - (y - project.view.centerY) * project.view.scale,
  };
}

test('vertex grips keep Z, preview without saving, cancel with Escape, and commit as one undoable move', async ({
  page,
}, info) => {
  const original = await setup(page);
  await select(page, 'Driveway');
  const grip = page.getByTestId('vertex-grip-1'),
    box = (await grip.boundingBox())!,
    destination = await at(page, 140, 30);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(destination.x, destination.y, { steps: 4 });
  expect((await current(page)).entities).toEqual(original.entities);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect((await current(page)).entities).toEqual(original.entities);
  await select(page, 'Driveway');
  const again = (await page.getByTestId('vertex-grip-1').boundingBox())!;
  await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
  await page.mouse.down();
  await page.mouse.move(destination.x, destination.y, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => (await current(page)).entities[0].points[1])
    .toEqual({ x: 140, y: 30, z: 102 });
  await page.screenshot({ path: info.outputPath('engineering-workspace.png') });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities).toEqual(original.entities);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities[0].points[1].x).toBe(140);
});

test('grip snap cycling keeps the moved vertex Z even when target-elevation acquisition is enabled', async ({
  page,
}) => {
  const project = fixture();
  project.entities.push({
    ...project.entities[2],
    id: 'alternate-spot',
    name: 'Alternate control',
    points: [{ x: 160, y: 140, z: 999 }],
  });
  await setup(page, project);
  await page.getByTestId('tool-polyline').click();
  await page.locator('.snap-options summary').click();
  await page.getByLabel('Match target elevation', { exact: true }).check();
  await select(page, 'Driveway');
  const grip = (await page.getByTestId('vertex-grip-1').boundingBox())!,
    target = await at(page, 160, 140);
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 4 });
  const feedback = page.getByTestId('snap-feedback');
  await expect(feedback).toContainText('XY only · grip Z retained');
  const before = await feedback.textContent();
  await page.keyboard.press('Tab');
  await expect(feedback).not.toHaveText(before!);
  await page.mouse.up();
  await expect
    .poll(async () => (await current(page)).entities[0].points[1])
    .toEqual({ x: 160, y: 140, z: 102 });
  expect((await current(page)).entities[2]).toEqual(project.entities[2]);
  expect((await current(page)).entities[3]).toEqual(project.entities[3]);
});

test('vertex insertion splits closing arcs exactly, protected removal explains the conflict, and straight removal preserves Z', async ({
  page,
}) => {
  const original = await setup(page);
  await select(page, 'Curved lot');
  await page.locator('.geometry-edit-panel summary').click();
  await page.getByLabel('Vertex to edit').selectOption('3');
  await page.getByRole('button', { name: 'Insert midpoint', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities[1].points.length).toBe(5);
  const inserted = (await current(page)).entities[1];
  expect(inserted.points[4]).toEqual({ x: 20, y: 90, z: 100 });
  expect(inserted.bulges![3]).toBeCloseTo(Math.tan(Math.PI / 8), 12);
  expect(inserted.bulges![4]).toBeCloseTo(Math.tan(Math.PI / 8), 12);
  await page.getByRole('button', { name: 'Remove vertex', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'touches an arc' })).toBeVisible();
  expect((await current(page)).entities[1]).toEqual(inserted);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities).toEqual(original.entities);
  await select(page, 'Driveway');
  await page.locator('.geometry-edit-panel summary').click();
  await page.getByLabel('Vertex to edit').selectOption('1');
  await page.getByRole('button', { name: 'Remove vertex', exact: true }).click();
  await expect
    .poll(async () => (await current(page)).entities[0].points)
    .toEqual([original.entities[0].points[0], original.entities[0].points[2]]);
});

test('multi-selection moves and copies a group without changing originals and supports one-step undo and select-all/delete', async ({
  page,
}) => {
  const original = await setup(page);
  await select(page, 'Driveway');
  await select(page, 'Curved lot', true);
  await page.getByRole('button', { name: 'Properties', exact: true }).click();
  await expect(page.getByLabel('Selection editing')).toContainText('2 FEATURES');
  await page.getByLabel('Selection displacement X').fill('10.25');
  await page.getByLabel('Selection displacement Y').fill('-5.75');
  await page.getByRole('button', { name: 'Move selection', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities[0].points[0].x).toBe(30.25);
  expect((await current(page)).entities[1].points[0]).toEqual({ x: 50.25, y: 64.25, z: 100 });
  expect((await current(page)).entities[2]).toEqual(original.entities[2]);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities).toEqual(original.entities);
  await page.getByLabel('Selection displacement X').fill('20');
  await page.getByLabel('Selection displacement Y').fill('0');
  await page.getByRole('button', { name: 'Copy selection', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities.length).toBe(5);
  const copied = await current(page);
  expect(copied.entities.slice(0, 3)).toEqual(original.entities);
  expect(new Set(copied.entities.map((entity) => entity.id)).size).toBe(5);
  expect(copied.entities[4].bulges).toEqual(original.entities[1].bulges);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities).toEqual(original.entities);
  await page.locator('svg.canvas-svg').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await expect(page.getByLabel('Selection editing')).toContainText('3 FEATURES');
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await current(page)).entities.length).toBe(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities).toEqual(original.entities);
});

test('canvas window/crossing selection and group drag use world coordinates and the project register remains compact', async ({
  page,
}, info) => {
  const original = await setup(page);
  const a = await at(page, 10, 10),
    b = await at(page, 170, 35);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await expect(page.getByTestId('selection-window')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByLabel('Selection editing')).toContainText('1 FEATURE');
  await page.locator('svg.canvas-svg').focus();
  await page.keyboard.press('ControlOrMeta+A');
  const start = await at(page, 70, 20),
    end = await at(page, 80, 30);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => (await current(page)).entities[0].points[0])
    .toEqual({ x: 30, y: 30, z: 100 });
  expect((await current(page)).entities[1].points[0]).toEqual({ x: 50, y: 80, z: 100 });
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities).toEqual(original.entities);
  await page.keyboard.press('Escape');
  const c = await at(page, 110, 50),
    d = await at(page, 90, 15);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(d.x, d.y, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByLabel('Selection editing')).toContainText('1 FEATURE');
  await page.getByRole('button', { name: 'Back to projects', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('engineering-project-register.png') });
});
