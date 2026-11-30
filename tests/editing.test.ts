import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import {
  insertMidpoint,
  moveVertex,
  removeVertex,
  selectInBox,
  translateSelection,
} from '../src/core/editing';
import { arcFromBulge, entityLength, entitySignedArea } from '../src/core/geometry';
import { importReference, previewDxf, readSource } from '../src/core/import';
import { createProject, parseProject, serializeProject } from '../src/core/project';
import { exportDxf } from '../src/core/dxf';
import type { DrawingEntity, Point } from '../src/core/types';

const p = (x: number, y: number, z = 100): Point => ({ x, y, z });
const close = (a: number, b: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
const fixture = () => {
  const project = createProject('Geometry editing');
  project.schemaVersion = 2;
  project.entities = [
    {
      id: 'line',
      kind: 'polyline',
      name: 'Driveway',
      layer: 'FG',
      closed: false,
      points: [p(0, 0, 100), p(100, 0, 102), p(150, 0, 101)],
    },
    {
      id: 'arc',
      kind: 'boundary',
      name: 'Rounded lot',
      layer: 'LOT',
      closed: true,
      points: [p(-5, -5), p(5, -5), p(5, 5), p(-5, 5)],
      bulges: [0, 1, 0, 1],
    },
    {
      id: 'spot',
      kind: 'point',
      name: 'Benchmark',
      layer: 'CONTROL',
      closed: false,
      points: [p(25, 25, 105.125)],
    },
  ] satisfies DrawingEntity[];
  return project;
};

test('grip moves change only the chosen XY and preserve source Z, metadata and all other vertices', () => {
  const project = fixture(),
    original = structuredClone(project);
  const result = moveVertex(project, 'line', 1, { x: 120.25, y: -5.75 });
  assert.deepEqual(result.points, [p(0, 0, 100), p(120.25, -5.75, 102), p(150, 0, 101)]);
  assert.equal(result.id, 'line');
  assert.equal(result.layer, 'FG');
  assert.deepEqual(project, original);
  const curved = moveVertex(project, 'arc', 1, { x: 15, y: -5 });
  assert.deepEqual(curved.bulges, [0, 1, 0, 1]);
  assert.ok(curved.points.every((point) => point.z === 100));
  assert.doesNotThrow(() => exportDxf({ ...project, entities: [curved] }));
});

test('invalid grip edits fail atomically, including degenerate arcs and unsupported coordinate values', () => {
  const project = fixture(),
    before = serializeProject(project);
  for (const value of [NaN, Infinity, -Infinity, 1e12 + 1])
    assert.throws(() => moveVertex(project, 'line', 0, { x: value, y: 0 }));
  for (const index of [-1, 0.5, 3, NaN])
    assert.throws(() => moveVertex(project, 'line', index, p(1, 1)), /valid vertex/);
  assert.throws(() => moveVertex(project, 'arc', 1, p(5, 5)), /distinct endpoints/);
  assert.equal(serializeProject(project), before);
});

test('straight midpoint insertion interpolates XYZ without changing IDs, closure, layers or existing source coordinates', () => {
  const project = fixture(),
    before = structuredClone(project);
  const result = insertMidpoint(project, 'line', 0);
  assert.deepEqual(result.points, [p(0, 0, 100), p(50, 0, 101), p(100, 0, 102), p(150, 0, 101)]);
  assert.equal(result.bulges, undefined);
  assert.equal(result.id, 'line');
  assert.deepEqual(project, before);
  assert.deepEqual(
    removeVertex({ ...project, entities: [result] }, 'line', 1),
    project.entities[0],
  );
});

for (const bulge of [-2.414213562373095, -1, -0.25, 0.25, 1, 2.414213562373095])
  test(`midpoint insertion preserves the exact circle and total sweep for bulge ${bulge}`, () => {
    const project = fixture();
    project.entities = [
      {
        ...project.entities[0],
        points: [p(2000000.25, 5000000.75), p(2000020.25, 5000000.75)],
        bulges: [bulge, 0],
      },
    ];
    const original = project.entities[0],
      before = structuredClone(original),
      arc = arcFromBulge(original.points[0], original.points[1], bulge)!;
    const result = insertMidpoint(project, 'line', 0);
    assert.equal(result.points.length, 3);
    close(result.points[1].x, 2000010.25);
    close(result.points[1].y, 5000000.75 - bulge * 10);
    assert.equal(result.points[1].z, 100);
    close(entityLength(result), entityLength(original));
    for (let i = 0; i < 2; i++) {
      const half = arcFromBulge(result.points[i], result.points[i + 1], result.bulges![i])!;
      close(half.center.x, arc.center.x, 1e-8);
      close(half.center.y, arc.center.y, 1e-8);
      close(half.radius, arc.radius, 1e-8);
      close(half.sweep * 2, arc.sweep);
    }
    assert.equal(result.bulges![2], 0);
    assert.deepEqual(original, before);
    assert.deepEqual(
      parseProject(serializeProject({ ...project, entities: [result] })).entities[0],
      result,
    );
  });

test('splitting a curved closing edge retains closure, area, length and the start vertex', () => {
  const project = fixture(),
    original = project.entities[1],
    result = insertMidpoint(project, 'arc', 3);
  assert.equal(result.closed, true);
  assert.deepEqual(result.points[0], original.points[0]);
  assert.deepEqual(result.points[4], p(-10, 0));
  close(entityLength(result), 20 + 10 * Math.PI);
  close(entitySignedArea(result), 100 + 25 * Math.PI);
  assert.equal(result.bulges!.length, 5);
});

test('vertex removal preserves surviving XYZ and refuses under-defined shapes, spots and either adjacent arc', () => {
  const project = fixture(),
    before = serializeProject(project);
  assert.deepEqual(removeVertex(project, 'line', 1).points, [p(0, 0, 100), p(150, 0, 101)]);
  for (const index of [0, 1, 2, 3])
    assert.throws(() => removeVertex(project, 'arc', index), /touches an arc/);
  assert.throws(() => removeVertex(project, 'spot', 0), /too few/);
  const two = {
    ...project,
    entities: [{ ...project.entities[0], points: project.entities[0].points.slice(0, 2) }],
  };
  assert.throws(() => removeVertex(two, 'line', 0), /too few/);
  assert.throws(() => insertMidpoint(project, 'line', 2), /outgoing edge/);
  assert.throws(() => insertMidpoint(project, 'spot', 0), /outgoing edge/);
  assert.equal(serializeProject(project), before);
});

test('open endpoint and closed first-vertex removal keep outgoing bulges aligned, including zero arrays', () => {
  const project = fixture();
  project.entities[0].bulges = [0, 0, 0];
  assert.deepEqual(removeVertex(project, 'line', 0).bulges, [0, 0]);
  assert.deepEqual(removeVertex(project, 'line', 2).bulges, [0, 0]);
  project.entities[1].bulges = [0, 0, 0, 0];
  const result = removeVertex(project, 'arc', 0);
  assert.equal(result.closed, true);
  assert.deepEqual(result.points, project.entities[1].points.slice(1));
  assert.deepEqual(result.bulges, [0, 0, 0]);
});

test('group translation preserves Z, IDs, names, exact curves and unselected geometry as one immutable result', () => {
  const project = fixture(),
    before = structuredClone(project);
  const result = translateSelection(project, ['arc', 'line', 'arc'], 10.25, -3.75);
  assert.deepEqual(result.selection, ['line', 'arc']);
  assert.deepEqual(result.entities[2], project.entities[2]);
  for (const entity of result.entities.slice(0, 2)) {
    const source = project.entities.find((item) => item.id === entity.id)!;
    assert.equal(entity.name, source.name);
    assert.deepEqual(entity.bulges, source.bulges);
    assert.deepEqual(
      entity.points,
      source.points.map((p) => ({ ...p, x: p.x + 10.25, y: p.y - 3.75 })),
    );
  }
  assert.deepEqual(project, before);
});

test('group copies receive independent identities and mutable geometry while every original remains intact', () => {
  const project = fixture(),
    before = structuredClone(project),
    result = translateSelection(project, ['line', 'arc'], 20, -10, true);
  assert.equal(result.entities.length, 5);
  assert.equal(new Set(result.entities.map((entity) => entity.id)).size, 5);
  assert.deepEqual(result.entities.slice(0, 3), project.entities);
  assert.deepEqual(
    result.selection,
    result.entities.slice(3).map((entity) => entity.id),
  );
  result.entities[4].bulges![1] = -1;
  result.entities[4].points[0].z = 999;
  assert.deepEqual(result.entities[1], project.entities[1]);
  assert.deepEqual(project, before);
});

test('a bad group member or coordinate rejects the whole operation without a partial move/copy', () => {
  const project = fixture(),
    before = structuredClone(project);
  for (const ids of [[], ['line', 'missing']])
    assert.throws(() => translateSelection(project, ids, 1, 1));
  for (const copy of [false, true]) {
    assert.throws(() => translateSelection(project, ['line', 'arc'], Infinity, 0, copy), /finite/);
    assert.throws(() => translateSelection(project, ['line', 'arc'], 1e12, 0, copy), /range/);
  }
  assert.deepEqual(project, before);
});

test('window selection requires whole curved extents; crossing selection tests actual lines and arcs without bbox false positives', () => {
  const project = fixture();
  project.entities = [{ ...project.entities[0], points: [p(0, 0), p(20, 0)], bulges: [-1, 0] }];
  assert.deepEqual(selectInBox(project, p(-1, -1), p(21, 11)), ['line']);
  assert.deepEqual(selectInBox(project, p(-1, -1), p(21, 1)), []);
  assert.deepEqual(selectInBox(project, p(11, 9), p(9, 11)), ['line']);
  assert.deepEqual(selectInBox(project, p(11, -1), p(9, 1)), []);
  assert.deepEqual(selectInBox(project, p(1, 9), p(-1, 11)), []);
  project.entities = [fixture().entities[0], fixture().entities[2]];
  assert.deepEqual(selectInBox(project, p(80, -1), p(70, 1)), ['line']);
  assert.deepEqual(selectInBox(project, p(24, 24), p(26, 26)), ['spot']);
  assert.throws(() => selectInBox(project, p(NaN, 0), p(1, 1)), /finite/);
});

test('all editing operations and box selection leave locked imported sources intact', async () => {
  const file = await readSource(
    'base-plan.dxf',
    await readFile(new URL('./fixtures/import/base-plan.dxf', import.meta.url)),
  );
  const project = importReference(fixture(), file, previewDxf(file.text), {
    format: 'dxf',
    units: 'feet',
    context: { horizontal: '', vertical: '' },
    acceptIssues: true,
    alignment: { object: 0, vertex: 0, confirmed: true },
  });
  const source = structuredClone(project.references),
    id = project.references![0].entities[0].id;
  assert.throws(() => moveVertex(project, id, 0, p(0, 0)), /locked/);
  assert.throws(() => insertMidpoint(project, id, 0), /locked/);
  assert.throws(() => removeVertex(project, id, 0), /locked/);
  assert.throws(() => translateSelection(project, ['line', id], 10, 0), /locked/);
  assert.deepEqual(selectInBox(project, p(-1e8, -1e8), p(1e8, 1e8)), ['line', 'arc', 'spot']);
  translateSelection(project, ['line', 'arc'], 10, 10, true);
  assert.deepEqual(project.references, source);
});

test('a full 10,000-feature selection moves coherently and copying beyond the object limit leaves the source intact', () => {
  const project = createProject('Large group');
  project.entities = Array.from({ length: 10000 }, (_, i) => ({
    id: `point-${i}`,
    name: `Control ${i}`,
    kind: 'point' as const,
    layer: 'CONTROL',
    closed: false,
    points: [p(2000000.25 + i, 5000000.75 + i, -2.125)],
  }));
  const ids = project.entities.map((entity) => entity.id),
    result = translateSelection(project, ids, 0.125, -0.25);
  assert.equal(result.entities.length, 10000);
  assert.deepEqual(result.selection, ids);
  assert.deepEqual(result.entities[9999].points[0], p(2009999.375, 5009999.5, -2.125));
  assert.deepEqual(project.entities[9999].points[0], p(2009999.25, 5009999.75, -2.125));
  assert.throws(() => translateSelection(project, ids, 1, 1, true), /10,000 drawing objects/);
  assert.equal(project.entities.length, 10000);
});
