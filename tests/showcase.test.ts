import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createShowcaseProject, SHOWCASE_ID } from '../src/core/showcase';
import { parseProject, serializeProject, validateProject } from '../src/core/project';
import { annotationGeometry } from '../src/core/annotations';
import { exportDxf } from '../src/core/dxf';

test('the comprehensive sample is deterministic, isolated and portable with its original sources', () => {
  const project = validateProject(createShowcaseProject());
  assert.equal(project.id, SHOWCASE_ID);
  assert.equal(project.entities.length, 147);
  assert.equal(
    project.references!.reduce((n, source) => n + source.entities.length, 0),
    12,
  );
  assert.equal(project.annotations!.length, 7);
  assert.deepEqual(parseProject(serializeProject(project)), project);
  const second = createShowcaseProject();
  assert.deepEqual(second, project);
  second.references![0].entities[0].points[0].z = 999;
  second.entities[0].points[0].x = 0;
  assert.equal(project.references![0].entities[0].points[0].z, 102.1);
  assert.equal(project.entities[0].points[0].x, 5012);
});

test('the sample notes resolve to actual geometry and literal expected design controls', () => {
  const project = createShowcaseProject();
  const find = (id: string) => project.entities.find((e) => e.id === id)!;
  assert.deepEqual(find('ffe').points[0], { x: 5096, y: 10126, z: 106.75 });
  assert.deepEqual(find('garage-slab').points[0], { x: 5054, y: 10080, z: 106.25 });
  assert.equal(find('drive-mid').points[0].z, 104.25);
  const notes = new Map(
    project.annotations!.map((note) => [note.id, annotationGeometry(project, note)]),
  );
  assert.equal(notes.get('lot-depth')!.text, '220 ft (XY)');
  assert.equal(notes.get('lot-rear-width')!.text, '180 ft (XY)');
  assert.equal(notes.get('home-depth')!.text, '62 ft (XY)');
  assert.equal(notes.get('garage-width')!.text, '28 ft (XY)');
  assert.match(notes.get('drive-grade')!.text, /6\.6129/);
  assert.deepEqual(notes.get('drive-grade')!.a, { x: 5055, y: 10000, z: 102.15 });
  assert.deepEqual(notes.get('drive-grade')!.b, { x: 5055, y: 10062, z: 106.25 });
  assert.equal(notes.get('west-grade')!.text, 'A->B -1%');
  assert.equal(notes.get('east-grade')!.text, 'A->B -1%');
});

test('the sole public sample files match the current factory and lossless CAD export', () => {
  const stem = '../examples/Cedar-Ridge-Lot-07/Cedar-Ridge-Lot-07';
  const saved = parseProject(readFileSync(new URL(`${stem}.lotgrade`, import.meta.url), 'utf8'));
  assert.deepEqual(saved, createShowcaseProject());
  assert.equal(exportDxf(saved), readFileSync(new URL(`${stem}.dxf`, import.meta.url), 'ascii'));
});
