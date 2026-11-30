import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  createProject,
  parseProject,
  serializeProject,
  validateProject,
} from '../src/core/project';
import {
  drawingLayers,
  editableEntities,
  isMajorContour,
  layerKey,
  patchLayer,
} from '../src/core/layers';
import { exportEntities, visibleEntities } from '../src/core/references';
import { importReference, previewDxf, readSource } from '../src/core/import';
import {
  insertMidpoint,
  moveVertex,
  removeVertex,
  selectInBox,
  translateSelection,
} from '../src/core/editing';
import { previewGradeEdit } from '../src/core/grade';
import { exportDxf } from '../src/core/dxf';
import { layoutLabels } from '../src/core/labelLayout';
import type { DrawingEntity, Project } from '../src/core/types';

const p = (x: number, y: number, z = 100) => ({ x, y, z });
function fixture(): Project {
  const project = createProject('Layer controls');
  project.entities = [
    {
      id: 'line',
      kind: 'polyline',
      name: 'Driveway',
      layer: 'FG',
      closed: false,
      points: [p(0, 0), p(100, 0, 102), p(150, 0, 101)],
    },
    {
      id: 'spot',
      kind: 'point',
      name: 'Benchmark',
      layer: 'fg',
      closed: false,
      points: [p(20, 30, 105.125)],
    },
    {
      id: 'contour',
      kind: 'contour',
      name: 'Contour',
      layer: 'FG-CONT-MINOR',
      closed: false,
      points: [p(0, 40, 100), p(100, 40, 100)],
    },
    {
      id: 'building',
      kind: 'building',
      name: 'House',
      layer: 'BUILDING',
      closed: true,
      points: [p(10, 50), p(40, 50), p(40, 80), p(10, 80)],
    },
  ];
  return project;
}
test('inferred layers combine CAD names case-insensitively and preserve explicit purposes, prototype names and unused layers', () => {
  let project = fixture();
  assert.equal(drawingLayers(project).length, 3);
  assert.equal(drawingLayers(project).find((layer) => layer.name === 'FG')!.proposed, 2);
  project = validateProject(patchLayer(project, 'fg', { purpose: 'existing', color: 5 }));
  assert.equal(project.layers![0].name, 'FG');
  assert.equal(drawingLayers(project).find((layer) => layer.name === 'FG')!.purpose, 'existing');
  for (const name of ['constructor', '__proto__', 'toString'])
    project = validateProject(patchLayer(project, name, { purpose: 'checks' }));
  assert.equal(drawingLayers(project).length, 6);
  assert.deepEqual(parseProject(serializeProject(project)), project);
});
for (const visible of [false, true])
  for (const locked of [false, true])
    for (const includeInExport of [false, true])
      test(`layer Show=${visible}, Lock=${locked}, DXF=${includeInExport} has independent display, editing and export scope`, () => {
        const base = fixture(),
          before = structuredClone(base),
          project = validateProject(patchLayer(base, 'FG', { visible, locked, includeInExport }));
        assert.deepEqual(
          visibleEntities(project)
            .filter((entity) => layerKey(entity.layer) === 'FG')
            .map((entity) => entity.id),
          visible ? ['line', 'spot'] : [],
        );
        assert.deepEqual(
          editableEntities(project)
            .filter((entity) => layerKey(entity.layer) === 'FG')
            .map((entity) => entity.id),
          visible && !locked ? ['line', 'spot'] : [],
        );
        assert.deepEqual(
          exportEntities(project)
            .filter((entity) => layerKey(entity.layer) === 'FG')
            .map((entity) => entity.id),
          includeInExport ? ['line', 'spot'] : [],
        );
        assert.deepEqual(base, before);
        assert.deepEqual(project.entities, base.entities);
      });
test('all edit entry points reject hidden/locked targets atomically while locked geometry remains a snap/check source', () => {
  for (const flags of [{ locked: true }, { visible: false }]) {
    const project = validateProject(patchLayer(fixture(), 'fg', flags)),
      before = serializeProject(project);
    for (const operation of [
      () => moveVertex(project, 'line', 0, p(5, 5)),
      () => insertMidpoint(project, 'line', 0),
      () => removeVertex(project, 'line', 1),
      () => translateSelection(project, ['line', 'building'], 1, 1),
      () => translateSelection(project, ['line'], 1, 1, true),
      () => previewGradeEdit(project, 'line', 0, 'a', 2),
    ])
      assert.throws(operation, /hidden or locked/);
    assert.ok(!selectInBox(project, p(-100, -100), p(300, 300)).includes('line'));
    assert.equal(serializeProject(project), before);
  }
  const locked = patchLayer(fixture(), 'FG', { locked: true });
  assert.ok(visibleEntities(locked).some((entity) => entity.id === 'line'));
});
test('session isolation never changes saved settings or delivered geometry and cannot resurrect a hidden layer', () => {
  const project = validateProject(patchLayer(fixture(), 'FG', { visible: false })),
    before = serializeProject(project),
    all = exportDxf(project);
  assert.deepEqual(visibleEntities(project, ['FG']), []);
  assert.deepEqual(
    editableEntities(project, ['BUILDING']).map((entity) => entity.id),
    ['building'],
  );
  assert.deepEqual(selectInBox(project, p(-100, -100), p(200, 200), ['BUILDING']), ['building']);
  assert.equal(exportDxf(project), all);
  assert.equal(serializeProject(project), before);
});
test('reference source Show/DXF and global layer Show/DXF intersect explicitly without modifying preserved source geometry', async () => {
  const file = await readSource(
    'base-plan.dxf',
    await readFile(new URL('./fixtures/import/base-plan.dxf', import.meta.url)),
  );
  let project = importReference(fixture(), file, previewDxf(file.text), {
    format: 'dxf',
    units: 'feet',
    context: { horizontal: '', vertical: '' },
    acceptIssues: true,
    alignment: { object: 0, vertex: 0, confirmed: true },
  });
  const original = structuredClone(project.references);
  project = validateProject(
    patchLayer(project, 'EXISTING-ROAD', {
      visible: false,
      includeInExport: true,
      locked: true,
      purpose: 'existing',
    }),
  );
  project.references![0].includeInExport = true;
  assert.ok(!visibleEntities(project).some((entity) => entity.layer === 'EXISTING-ROAD'));
  assert.ok(exportEntities(project).some((entity) => entity.layer === 'EXISTING-ROAD'));
  project = validateProject(
    patchLayer(project, 'EXISTING-ROAD', { visible: true, includeInExport: false }),
  );
  assert.ok(visibleEntities(project).some((entity) => entity.layer === 'EXISTING-ROAD'));
  assert.ok(!exportEntities(project).some((entity) => entity.layer === 'EXISTING-ROAD'));
  assert.deepEqual(project.references![0].entities, original![0].entities);
  assert.equal(project.references![0].contentBase64, original![0].contentBase64);
  const again = importReference(project, file, previewDxf(file.text), {
    format: 'dxf',
    units: 'feet',
    context: { horizontal: '', vertical: '' },
    acceptIssues: true,
    alignment: { object: 0, vertex: 0, confirmed: true },
  });
  assert.equal(again.schemaVersion, 4);
  assert.deepEqual(again.layers, project.layers);
});
test('new display/label metadata requires schema 4 and malformed layers cannot be saved or exported', () => {
  const base = validateProject(patchLayer(fixture(), 'FG', { color: 5 }));
  for (const version of [1, 2, 3])
    assert.throws(() => validateProject({ ...base, schemaVersion: version }), /schema version 4/);
  const changes: ((p: Project) => void)[] = [
    (p) => {
      p.drafting = { referenceOpacity: 0.5, labelDensity: ['all'] as never, contourMajorEvery: 5 };
    },
    (p) => {
      p.layers!.push({ ...p.layers![0], name: 'fg' });
    },
    (p) => {
      p.layers![0].name = 'bad\n0\nEOF';
    },
    (p) => {
      p.layers![0].color = 0;
    },
    (p) => {
      p.layers![0].color = 256;
    },
    (p) => {
      p.layers![0].color = 3.5;
    },
    (p) => {
      p.layers![0].locked = 'false' as unknown as boolean;
    },
    (p) => {
      p.layers![0].purpose = 'constructor' as never;
    },
    (p) => {
      p.drafting = { referenceOpacity: 0, labelDensity: 'all', contourMajorEvery: 5 };
    },
    (p) => {
      p.drafting = { referenceOpacity: 0.5, labelDensity: 'bogus' as never, contourMajorEvery: 5 };
    },
    (p) => {
      p.entities[0].label = { visible: true, offsetX: Infinity, offsetY: 0, textHeight: 0.8 };
    },
  ];
  for (const mutate of changes) {
    const project = structuredClone(base);
    mutate(project);
    assert.throws(() => serializeProject(project));
    assert.throws(() => exportDxf(project));
  }
  assert.equal(parseProject(serializeProject(base)).layers![0].color, 5);
});
test('major contours follow elevation and interval including negative Z, with no changes to geometry or layers', () => {
  const project = fixture();
  project.schemaVersion = 4;
  project.settings.contourInterval = 0.5;
  for (const [z, expected] of [
    [100, true],
    [100.5, false],
    [-2.5, true],
    [-2, false],
    [100.123, false],
  ] as const) {
    const entity: DrawingEntity = { ...project.entities[2], points: [p(0, 0, z), p(10, 0, z)] };
    assert.equal(isMajorContour(project, entity), expected);
  }
});
test('reduced label density is deterministic, prioritizes review/selected controls, and leaves saved coordinates intact', () => {
  const labels = [
    { id: 'contour', x: 20, y: 20, text: '100.125', priority: 0 },
    { id: 'grade', x: 20, y: 20, text: 'A->B +2%', priority: 2 },
    { id: 'selected', x: 20, y: 20, text: 'Benchmark', priority: 3 },
    { id: 'remote', x: 200, y: 100, text: 'Independent', priority: 0 },
  ];
  const before = structuredClone(labels);
  assert.deepEqual([...layoutLabels(labels, 'reduced', 400, 300)], ['selected', 'remote']);
  assert.equal(layoutLabels(labels, 'all', 400, 300).size, 4);
  assert.equal(layoutLabels(labels, 'none', 400, 300).size, 0);
  assert.deepEqual(labels, before);
});
