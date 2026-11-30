import {
  test,
  expect,
  _electron as electron,
  type Page,
  type ElectronApplication,
} from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createProject, serializeProject } from '../src/core/project';
import {
  importReference,
  previewPoints,
  readPointTable,
  readSource,
  previewDxf,
} from '../src/core/import';
import { createAnnotation, controlFromSnap } from '../src/core/annotations';
import { patchLayer } from '../src/core/layers';
import type { Project } from '../src/core/types';

async function fixture(): Promise<Project> {
  const project = createProject('Layer drafting');
  project.entities = [
    {
      id: 'line',
      kind: 'polyline',
      name: 'Driveway',
      layer: 'FG',
      closed: false,
      points: [
        { x: 20, y: 20, z: 100 },
        { x: 120, y: 20, z: 102 },
        { x: 160, y: 20, z: 101 },
      ],
    },
    {
      id: 'major',
      kind: 'contour',
      name: 'Major contour',
      layer: 'FG-CONT-MINOR',
      closed: false,
      points: [
        { x: 20, y: 80, z: 100 },
        { x: 160, y: 80, z: 100 },
      ],
    },
    {
      id: 'minor',
      kind: 'contour',
      name: 'Minor contour',
      layer: 'FG-CONT-MINOR',
      closed: false,
      points: [
        { x: 20, y: 100, z: 101 },
        { x: 160, y: 100, z: 101 },
      ],
    },
    {
      id: 'house',
      kind: 'building',
      name: 'House',
      layer: 'BUILDING',
      closed: true,
      points: [
        { x: 60, y: 130, z: 103 },
        { x: 100, y: 130, z: 103 },
        { x: 100, y: 170, z: 103 },
        { x: 60, y: 170, z: 103 },
      ],
    },
    {
      id: 'spot',
      kind: 'point',
      name: 'Benchmark',
      layer: 'CONTROL',
      closed: false,
      points: [{ x: 180, y: 180, z: 99.875 }],
    },
  ];
  const source = await readSource(
      'survey.csv',
      Buffer.from('1,20,200,100,Road\n2,120,200,102,Threshold\n'),
    ),
    pointFormat = {
      delimiter: ',' as const,
      header: false,
      columns: { pointNumber: 0, x: 1, y: 2, z: 3, description: 4 },
    };
  const imported = importReference(
    project,
    source,
    previewPoints(readPointTable(source.text, ','), pointFormat),
    {
      format: 'points',
      units: 'feet',
      context: { horizontal: 'Local survey grid', vertical: 'Local benchmark' },
      pointFormat,
      acceptIssues: false,
      alignment: { object: 0, vertex: 0, confirmed: true },
    },
  );
  imported.view = { centerX: 100, centerY: 110, scale: 3 };
  return imported;
}
async function setup(page: Page, seeded?: Project) {
  const project = seeded ?? (await fixture());
  await page.addInitScript((p) => {
    if (!localStorage.getItem('lotgrade.projects.v1'))
      localStorage.setItem('lotgrade.projects.v1', JSON.stringify([p]));
  }, project);
  await page.goto('/');
  await page.getByRole('button', { name: 'Open Layer drafting', exact: true }).click();
  return project;
}
const current = (page: Page): Promise<Project> =>
  page.evaluate(async () =>
    window.lotgrade
      ? (await window.lotgrade.listProjects()).find((p) => p.name === 'Layer drafting')!
      : JSON.parse(localStorage.getItem('lotgrade.projects.v1')!)[0],
  );
async function layers(page: Page, name: string) {
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  const row = page.locator(`.layer-row[data-layer="${name}"]`);
  if (!(await row.evaluate((element) => (element as HTMLDetailsElement).open)))
    await row.locator('summary').click();
  return row;
}
async function select(page: Page, name: string) {
  await page.getByRole('button', { name: /^Features/ }).click();
  await page.getByRole('button', { name: new RegExp('^' + name) }).click();
}
async function at(page: Page, x: number, y: number) {
  const project = await current(page),
    box = (await page.getByTestId('drawing-canvas').boundingBox())!;
  return {
    x: box.x + box.width / 2 + (x - project.view.centerX) * project.view.scale,
    y: box.y + box.height / 2 - (y - project.view.centerY) * project.view.scale,
  };
}
async function pick(page: Page, x: number, y: number) {
  const point = await at(page, x, y);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.up();
}
async function download(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByTestId('export-dxf').click();
  return readFile((await (await pending).path())!, 'utf8');
}
async function beginNote(page: Page) {
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await page.getByRole('button', { name: 'Pick annotation controls', exact: true }).click();
  await pick(page, 20, 20);
  await pick(page, 120, 20);
}

test('layer show/lock/export states govern the actual plan, group edits and save/reopen independently', async ({
  page,
}, info) => {
  const original = await setup(page);
  await layers(page, 'FG');
  await page.getByLabel('Show layer FG', { exact: true }).uncheck();
  await expect(page.locator('[data-entity-id="line"]')).toHaveCount(0);
  expect(previewDxf(await download(page)).entities.some((entity) => entity.layer === 'FG')).toBe(
    true,
  );
  await page.getByRole('button', { name: /^Features/ }).click();
  await expect(page.getByRole('button', { name: /^Driveway/ })).toBeDisabled();
  await layers(page, 'FG');
  await page.getByLabel('Show layer FG', { exact: true }).check();
  await page.getByLabel('Lock layer FG', { exact: true }).check();
  await expect(page.locator('[data-entity-id="line"]')).toHaveAttribute('data-locked', 'true');
  await page.locator('svg.canvas-svg').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await expect(page.getByLabel('Selection editing')).toContainText('4 FEATURES');
  await page.keyboard.press('Delete');
  await expect
    .poll(async () => (await current(page)).entities.map((entity) => entity.id))
    .toEqual(['line']);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await current(page)).entities).toEqual(original.entities);
  await page.getByTestId('tool-grade').click();
  await pick(page, 20, 20);
  await pick(page, 120, 20);
  await expect(page.getByTestId('grade-percent')).toHaveText('+2%');
  await layers(page, 'FG');
  await page.getByLabel('Export layer FG', { exact: true }).uncheck();
  expect(previewDxf(await download(page)).entities.some((entity) => entity.layer === 'FG')).toBe(
    false,
  );
  await page.getByLabel('Color of layer FG', { exact: true }).selectOption('5');
  await page.screenshot({ path: info.outputPath('engineering-layer-manager.png') });
  await page.reload();
  await page.getByRole('button', { name: 'Open Layer drafting', exact: true }).click();
  await layers(page, 'FG');
  await expect(page.getByLabel('Lock layer FG', { exact: true })).toBeChecked();
  await expect(page.getByLabel('Export layer FG', { exact: true })).not.toBeChecked();
  expect((await current(page)).schemaVersion).toBe(4);
  expect((await current(page)).entities).toEqual(original.entities);
});

test('new current layers accept precise drawing and repairing a locked target preserves the pending draft', async ({
  page,
}) => {
  const original = await setup(page);
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByLabel('New layer name', { exact: true }).fill('DRAINAGE');
  await page.getByRole('button', { name: 'Add layer', exact: true }).click();
  let row = await layers(page, 'DRAINAGE');
  await row.getByRole('button', { name: 'Use for drawing', exact: true }).click();
  const precise = async (x: number, y: number) => {
    const panel = page.locator('.precision-entry');
    if (!(await panel.evaluate((element) => (element as HTMLDetailsElement).open)))
      await panel.locator('summary').click();
    await page.getByLabel('Placement X', { exact: true }).fill(String(x));
    await page.getByLabel('Placement Y', { exact: true }).fill(String(y));
    await page.getByRole('button', { name: 'Place point', exact: true }).click();
  };
  await page.getByTestId('tool-polyline').click();
  await precise(20.25, 55.75);
  await precise(80.25, 55.75);
  await page.getByRole('button', { name: 'Finish line', exact: true }).click();
  await expect
    .poll(async () => (await current(page)).entities.length)
    .toBe(original.entities.length + 1);
  expect((await current(page)).entities.at(-1)!.layer).toBe('DRAINAGE');
  row = await layers(page, 'DRAINAGE');
  await page.getByLabel('Lock layer DRAINAGE', { exact: true }).check();
  await page.getByRole('button', { name: 'Properties', exact: true }).click();
  await precise(20.25, 60.75);
  await precise(80.25, 60.75);
  await page.getByRole('button', { name: 'Finish line', exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'drawing layer is hidden, locked' }),
  ).toBeVisible();
  expect((await current(page)).entities.length).toBe(original.entities.length + 1);
  await expect(page.getByTestId('draft-path')).toHaveCount(1);
  await layers(page, 'DRAINAGE');
  await page.getByLabel('Lock layer DRAINAGE', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Finish line', exact: true }).click();
  await expect
    .poll(async () => (await current(page)).entities.length)
    .toBe(original.entities.length + 2);
  expect((await current(page)).entities.at(-1)!.points).toEqual([
    { x: 20.25, y: 60.75, z: 100 },
    { x: 80.25, y: 60.75, z: 100 },
  ]);
});

test('reference dimming, global/source visibility and purpose isolation preserve exact reference bytes and DXF scope', async ({
  page,
}) => {
  const original = await setup(page);
  await layers(page, 'SURVEY-POINTS');
  await page.getByLabel('Reference opacity', { exact: true }).selectOption('0.25');
  await expect(page.locator('[data-reference="true"]').first()).toHaveAttribute('opacity', '0.25');
  await page.getByLabel('Show layer SURVEY-POINTS', { exact: true }).uncheck();
  await expect(page.locator('[data-reference="true"]')).toHaveCount(0);
  await page.getByRole('button', { name: /^Features/ }).click();
  await page.locator('.reference-card summary').first().click();
  await page.getByLabel('Include reference survey.csv in DXF', { exact: true }).check();
  const before = await download(page);
  expect(
    previewDxf(before).entities.filter((entity) => entity.layer === 'SURVEY-POINTS'),
  ).toHaveLength(2);
  const house = await layers(page, 'BUILDING');
  await house.getByRole('button', { name: 'Isolate layer', exact: true }).click();
  await expect(page.locator('[data-entity-id]')).toHaveCount(1);
  await expect(page.locator('[data-entity-id="house"]')).toBeVisible();
  expect(await download(page)).toBe(before);
  await page.getByRole('button', { name: 'Restore isolation', exact: true }).click();
  await expect(
    page.locator('[data-entity-id="major"] [data-contour-class="major"]'),
  ).toHaveAttribute('stroke-width', '2.2');
  await expect(
    page.locator('[data-entity-id="minor"] [data-contour-class="minor"]'),
  ).toHaveAttribute('stroke-width', '1');
  expect((await current(page)).references![0].contentBase64).toBe(
    original.references![0].contentBase64,
  );
  expect((await current(page)).references![0].entities).toEqual(original.references![0].entities);
  await layers(page, 'SURVEY-POINTS');
  await page.getByLabel('Show layer SURVEY-POINTS', { exact: true }).check();
  await page.getByRole('button', { name: /^Features/ }).click();
  await page.locator('.reference-card summary').first().click();
  await page.getByLabel('Show reference survey.csv', { exact: true }).uncheck();
  await expect(page.locator('[data-reference="true"]')).toHaveCount(0);
});

test('labels drag independently of geometry, survive reopening and keep the same DXF when plan density is hidden', async ({
  page,
}) => {
  const original = await setup(page);
  await select(page, 'Benchmark');
  const label = page.getByTestId('feature-label-spot'),
    box = (await label.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 - 20, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(
      async () =>
        (await current(page)).entities.find((entity) => entity.id === 'spot')!.label !== undefined,
    )
    .toBe(true);
  expect((await current(page)).entities.find((entity) => entity.id === 'spot')!.points).toEqual(
    original.entities.find((entity) => entity.id === 'spot')!.points,
  );
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect
    .poll(async () => (await current(page)).entities.find((entity) => entity.id === 'spot')!.label)
    .toBeUndefined();
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await page.locator('summary').filter({ hasText: 'Label layout' }).click();
  await page.getByLabel('Label offset X', { exact: true }).fill('12.5');
  await page.getByLabel('Label offset X', { exact: true }).press('Enter');
  await page.getByLabel('Label text height', { exact: true }).fill('1.25');
  await page.getByLabel('Label text height', { exact: true }).press('Enter');
  const baseline = await download(page);
  expect(baseline).toContain('10\r\n192.5\r\n20\r\n');
  expect(baseline).toContain('Benchmark 99.875');
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByLabel('Plan label density', { exact: true }).selectOption('none');
  await expect(page.getByTestId('feature-label-spot')).toHaveCount(0);
  expect(await download(page)).toBe(baseline);
  await page.reload();
  await page.getByRole('button', { name: 'Open Layer drafting', exact: true }).click();
  expect(
    (await current(page)).entities.find((entity) => entity.id === 'spot')!.label!.offsetX,
  ).toBe(12.5);
  expect((await current(page)).drafting!.labelDensity).toBe('none');
});

test('live dimensions/grade notes move, update with grades and flag structural changes instead of exporting stale values', async ({
  page,
}, info) => {
  const original = await setup(page);
  await beginNote(page);
  await page.getByRole('button', { name: 'Add dimension', exact: true }).click();
  await expect.poll(async () => (await current(page)).annotations?.length).toBe(1);
  const first = (await current(page)).annotations![0],
    label = page.getByTestId(`annotation-label-${first.id}`);
  await expect(label).toHaveText('100 ft (XY)');
  const box = (await label.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 - 30, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await current(page)).annotations![0].offsetX).toBeCloseTo(10, 8);
  expect((await current(page)).entities).toEqual(original.entities);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(async () => (await current(page)).annotations![0].offsetX).toBe(0);
  await beginNote(page);
  await page.getByRole('button', { name: 'Add grade note', exact: true }).click();
  await expect.poll(async () => (await current(page)).annotations?.length).toBe(2);
  const grade = (await current(page)).annotations!.find(
    (annotation) => annotation.kind === 'grade',
  )!;
  await expect(page.getByTestId(`annotation-label-${grade.id}`)).toHaveText('A->B +2%');
  const unisolated = await download(page);
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await page.getByLabel('Layer purpose filter', { exact: true }).selectOption('checks');
  await page.getByRole('button', { name: 'Isolate purpose', exact: true }).click();
  await expect(page.locator('[data-entity-id]')).toHaveCount(0);
  await expect(page.getByTestId(`annotation-label-${grade.id}`)).toHaveText('A->B +2%');
  await expect(page.locator('.canvas-empty-hint')).toHaveCount(0);
  expect(await download(page)).toBe(unisolated);
  await page.getByRole('button', { name: 'Restore isolation', exact: true }).click();
  await select(page, 'Driveway');
  await page.locator('details.grade-panel summary').click();
  await page.getByLabel('Target grade percent', { exact: true }).fill('-3.25');
  await page.getByRole('button', { name: 'Apply grade', exact: true }).click();
  await expect(page.getByTestId(`annotation-label-${grade.id}`)).toHaveText('A->B -3.25%');
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await page.screenshot({ path: info.outputPath('engineering-review-notes.png') });
  await select(page, 'Driveway');
  await page.locator('.geometry-edit-panel summary').click();
  await page.getByRole('button', { name: 'Insert midpoint', exact: true }).click();
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'source vertex layout changed' }),
  ).toHaveCount(2);
  await expect(page.locator('[data-annotation-id]')).toHaveCount(0);
  await page.getByTestId('export-dxf').click();
  await expect(page.locator('.toast')).toContainText('cannot be exported');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTestId(`annotation-label-${grade.id}`)).toHaveText('A->B -3.25%');
  expect(await download(page)).toContain('A->B -3.25%');
  await page.reload();
  await page.getByRole('button', { name: 'Open Layer drafting', exact: true }).click();
  await expect(page.getByTestId(`annotation-label-${grade.id}`)).toHaveText('A->B -3.25%');
});

test('Fit preserves a finite view when only an isolated level-grade note remains and plan text is hidden', async ({
  page,
}) => {
  let project = await fixture();
  project.entities[0].points[1].z = 100;
  project.schemaVersion = 4;
  project.annotations = [
    createAnnotation(
      project,
      'grade',
      controlFromSnap(project, 'line:vertex:0')!,
      controlFromSnap(project, 'line:vertex:1')!,
    ),
  ];
  project = patchLayer(project, 'CHECK-GRADE', { purpose: 'checks' });
  project.drafting = { labelDensity: 'none', referenceOpacity: 0.7, contourMajorEvery: 5 };
  await setup(page, project);
  const row = await layers(page, 'CHECK-GRADE');
  await row.getByRole('button', { name: 'Isolate layer', exact: true }).click();
  await expect(page.locator('[data-entity-id]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fit drawing', exact: true }).click();
  await expect(page.locator('.toast').filter({ hasText: 'view is invalid' })).toHaveCount(0);
  expect((await current(page)).view).toEqual(project.view);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'More save options', exact: true }).click();
  await page.getByRole('button', { name: 'Save a copy…', exact: true }).click();
  const saved = JSON.parse(await readFile((await (await pending).path())!, 'utf8')) as Project;
  expect(saved.view).toEqual(project.view);
  expect(await download(page)).toContain('A->B 0%');
});

test('native schema 4 layer/annotation layout saves, exports and reopens through the working file without leaking local paths', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'lotgrade-layers-'));
  let application: ElectronApplication | undefined;
  const launch = async () => {
    const environment = Object.fromEntries(
      Object.entries(process.env).filter(
        ([key, value]) => key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined,
      ),
    ) as Record<string, string>;
    application = await electron.launch({
      ...(process.env.LOTGRADE_EXECUTABLE
        ? { executablePath: process.env.LOTGRADE_EXECUTABLE, args: [] }
        : { args: ['.'] }),
      env: { ...environment, LOTGRADE_USER_DATA: path.join(directory, 'profile') },
    });
    return application.firstWindow();
  };
  try {
    let project = await fixture();
    project.schemaVersion = 4;
    project.annotations = [
      createAnnotation(
        project,
        'grade',
        controlFromSnap(project, 'line:vertex:0')!,
        controlFromSnap(project, 'line:vertex:1')!,
      ),
    ];
    project = patchLayer(project, 'CHECK-GRADE', { purpose: 'checks' });
    const file = path.join(directory, 'review.lotgrade'),
      dxf = path.join(directory, 'review.dxf');
    await writeFile(file, serializeProject(project));
    let page = await launch();
    await application!.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    }, file);
    await page.getByRole('button', { name: 'Open project file', exact: true }).click();
    await expect(page.getByTestId('workspace')).toBeVisible();
    await layers(page, 'FG');
    await page.getByLabel('Show layer FG', { exact: true }).uncheck();
    await layers(page, 'BUILDING');
    await page.getByLabel('Lock layer BUILDING', { exact: true }).check();
    await page.getByRole('button', { name: 'Notes', exact: true }).click();
    await page.getByRole('button', { name: /^Grade note/ }).click();
    await page.getByLabel('Annotation offset X', { exact: true }).fill('12.5');
    await page.getByLabel('Annotation offset X', { exact: true }).press('Enter');
    await page.getByRole('button', { name: 'Save project', exact: true }).click();
    await expect
      .poll(async () => JSON.parse(await readFile(file, 'utf8')).annotations[0].offsetX)
      .toBe(12.5);
    const bytes = await readFile(file, 'utf8');
    expect(bytes).not.toContain(directory);
    expect(JSON.parse(bytes).schemaVersion).toBe(4);
    await application!.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    }, dxf);
    await page.getByTestId('export-dxf').click();
    await expect
      .poll(async () =>
        readFile(dxf, 'utf8')
          .then((text) => text.includes('A->B +2%'))
          .catch(() => false),
      )
      .toBe(true);
    await application!.close();
    application = undefined;
    page = await launch();
    await page.getByRole('button', { name: 'Open Layer drafting', exact: true }).click();
    await expect(page.locator('[data-entity-id="line"]')).toHaveCount(0);
    await expect(page.getByTestId(`annotation-label-${project.annotations![0].id}`)).toHaveText(
      'A->B +2%',
    );
    expect((await current(page)).references![0].contentBase64).toBe(
      project.references![0].contentBase64,
    );
  } finally {
    if (application) await application.close();
    await rm(directory, { recursive: true, force: true });
  }
});
