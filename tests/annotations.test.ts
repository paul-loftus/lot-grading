import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  annotationGeometry,
  controlFromSnap,
  createAnnotation,
  entityLabelPoint,
  exportAnnotations,
  topologyKey,
} from '../src/core/annotations';
import {
  createProject,
  parseProject,
  serializeProject,
  validateProject,
} from '../src/core/project';
import { insertMidpoint, moveVertex, removeVertex, translateSelection } from '../src/core/editing';
import { previewGradeEdit } from '../src/core/grade';
import { patchLayer } from '../src/core/layers';
import { exportDxf } from '../src/core/dxf';
import type { AnnotationControl, Project } from '../src/core/types';

const p = (x: number, y: number, z = 100) => ({ x, y, z });
function fixture(): Project {
  const project = createProject('Review controls');
  project.schemaVersion = 4;
  project.entities = [
    {
      id: 'driveway',
      kind: 'polyline',
      name: 'Driveway',
      layer: 'FG',
      closed: false,
      points: [
        p(2000000.25, 5000000.75),
        p(2000100.25, 5000000.75, 102),
        p(2000150.25, 5000040.75, 101),
      ],
    },
  ];
  return project;
}
const control = (project: Project, index: number): AnnotationControl =>
  controlFromSnap(project, `driveway:vertex:${index}`)!;
const annotated = (kind: 'grade' | 'dimension' = 'grade') => {
  const project = fixture();
  project.annotations = [createAnnotation(project, kind, control(project, 0), control(project, 1))];
  return project;
};
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1e-9, `${a} != ${b}`);

test('grade notes resolve current source elevations, use XY run and draw the actual downhill arrow without editing geometry', () => {
  const project = annotated(),
    before = serializeProject(project),
    geometry = annotationGeometry(project, project.annotations![0]);
  assert.equal(geometry.text, 'A->B +2%');
  assert.deepEqual(geometry.position, p(2000050.25, 5000004.75));
  assert.deepEqual(geometry.lines[0], [p(2000070.25, 5000000.75), p(2000030.25, 5000000.75)]);
  const edit = previewGradeEdit(project, 'driveway', 0, 'a', -3.25),
    revised = { ...project, entities: [edit.entity] };
  const next = annotationGeometry(revised, project.annotations![0]);
  assert.equal(next.text, 'A->B -3.25%');
  assert.deepEqual(next.lines[0], [p(2000030.25, 5000000.75), p(2000070.25, 5000000.75)]);
  assert.equal(serializeProject(project), before);
});
test('dimensions measure horizontal distance, use a constant annotation plane and move with source geometry', () => {
  const project = annotated('dimension'),
    annotation = project.annotations![0],
    geometry = annotationGeometry(project, annotation);
  assert.equal(geometry.text, '100 ft (XY)');
  assert.deepEqual(geometry.lines[1], [p(2000000.25, 4999992.75), p(2000100.25, 4999992.75)]);
  assert.ok(geometry.lines.flat().every((point) => point.z === 100));
  const moved = {
      ...project,
      entities: translateSelection(project, ['driveway'], 10.25, -5.75).entities,
    },
    next = annotationGeometry(moved, annotation);
  assert.equal(next.text, geometry.text);
  assert.deepEqual(next.position, p(2000060.5, 4999987));
  assert.deepEqual(project.entities[0].points[0], p(2000000.25, 5000000.75));
});
test('vertex moves refresh note values while structural insertion/removal cannot silently redirect controls or reactivate old indices', () => {
  const project = annotated('dimension'),
    annotation = project.annotations![0];
  const moved = {
    ...project,
    entities: [moveVertex(project, 'driveway', 1, { x: 2000100.25, y: 5000075.75 })],
  };
  assert.equal(annotationGeometry(moved, annotation).text, '125 ft (XY)');
  const inserted = { ...project, entities: [insertMidpoint(project, 'driveway', 0)] };
  assert.throws(() => annotationGeometry(inserted, annotation), /vertex layout changed/);
  assert.doesNotThrow(() => serializeProject(inserted));
  assert.throws(() => exportDxf(inserted), /Review annotation.*cannot be exported/);
  const removed = { ...inserted, entities: [removeVertex(inserted, 'driveway', 1)] };
  assert.equal(removed.entities[0].points.length, project.entities[0].points.length);
  assert.notEqual(topologyKey(removed.entities[0]), annotation.a.topology);
  assert.throws(() => annotationGeometry(removed, annotation), /vertex layout changed/);
  assert.equal(annotationGeometry(project, annotation).text, '100 ft (XY)');
});
test('deleted source controls stay explicitly unresolved; only excluded unresolved notes allow export', () => {
  const original = annotated(),
    project = { ...original, entities: [] };
  assert.throws(() => annotationGeometry(project, project.annotations![0]), /deleted/);
  assert.throws(() => exportDxf(project), /cannot be exported/);
  assert.deepEqual(parseProject(serializeProject(project)), project);
  const excluded = {
    ...project,
    annotations: project.annotations!.map((annotation) => ({
      ...annotation,
      includeInExport: false,
    })),
  };
  assert.doesNotThrow(() => exportDxf(excluded));
  const layerExcluded = patchLayer(project, 'CHECK-GRADE', { includeInExport: false });
  assert.doesNotThrow(() => exportDxf(layerExcluded));
  assert.throws(
    () => exportDxf(patchLayer(project, 'CHECK-GRADE', { visible: false })),
    /cannot be exported/,
  );
});
test('persistent controls support true arc midpoints/centers and reject ambiguous intersection identities', () => {
  const project = fixture();
  project.entities = [{ ...project.entities[0], points: [p(-10, 0), p(10, 0)], bulges: [-1, 0] }];
  assert.equal(controlFromSnap(project, 'driveway:segment:0:midpoint')!.kind, 'midpoint');
  const a = controlFromSnap(project, 'driveway:segment:0:midpoint')!,
    b = controlFromSnap(project, 'driveway:segment:0:center')!;
  const annotation = createAnnotation(project, 'dimension', a, b),
    geometry = annotationGeometry(project, annotation);
  assert.deepEqual(geometry.a, p(0, 10));
  assert.deepEqual(geometry.b, p(0, 0));
  assert.equal(geometry.text, '10 ft (XY)');
  assert.equal(controlFromSnap(project, 'driveway:segment:0:other:segment:0:intersection:0'), null);
  assert.equal(controlFromSnap(project, 'missing:vertex:0'), null);
  const straight = { ...project, entities: [{ ...project.entities[0], bulges: [0, 0] }] };
  assert.throws(() => annotationGeometry(straight, annotation), /no longer has an arc center/);
});
test('no-horizontal-run controls reject new notes and later degeneracy does not export an invented grade or dimension', () => {
  const project = annotated();
  project.entities[0].points[1].x = project.entities[0].points[0].x;
  assert.throws(
    () => createAnnotation(project, 'dimension', control(project, 0), control(project, 1)),
    /horizontal separation/,
  );
  assert.throws(
    () => annotationGeometry(project, project.annotations![0]),
    /no horizontal separation/,
  );
  assert.throws(() => exportDxf(project), /cannot be exported/);
});
test('world-unit feature labels retain Z and follow moved/copied geometry, with independent mutable layouts', () => {
  const project = fixture();
  project.entities[0].label = { visible: true, offsetX: 12.5, offsetY: -3.75, textHeight: 0.8 };
  const before = structuredClone(project),
    result = translateSelection(project, ['driveway'], 100, -50, true);
  const copy = result.entities[1],
    copyProject = { ...project, entities: result.entities };
  assert.deepEqual(entityLabelPoint(copyProject, copy), p(2000112.75, 4999947));
  copy.label!.offsetX = 999;
  assert.deepEqual(project, before);
  assert.equal(result.entities[0].label!.offsetX, 12.5);
  assert.deepEqual(parseProject(serializeProject(project)), project);
});
test('display density, opacity, isolation and hidden controls never change delivered annotation text or source precision', () => {
  const project = annotated(),
    baseline = exportDxf(project);
  for (const labelDensity of ['all', 'reduced', 'none'] as const) {
    const display = {
      ...project,
      drafting: { referenceOpacity: 0.25, labelDensity, contourMajorEvery: 5 },
    };
    assert.equal(exportDxf(display), baseline);
  }
  const hidden = patchLayer(project, 'FG', { visible: false });
  assert.equal(annotationGeometry(hidden, hidden.annotations![0]).text, 'A->B +2%');
  assert.equal(exportAnnotations(hidden).length, 1);
  assert.equal(project.entities[0].points[0].x, 2000000.25);
});
test('annotation and layout validation rejects malformed controls, duplicate IDs, invalid heights and unsafe metadata', () => {
  const project = annotated();
  const mutations: ((p: Project) => void)[] = [
    (p) => {
      p.annotations![0].a.kind = ['vertex'] as never;
    },
    (p) => {
      p.annotations![0].kind = ['grade'] as never;
    },
    (p) => {
      p.annotations![0].a.index = -1;
    },
    (p) => {
      p.annotations![0].a.index = 0.5;
    },
    (p) => {
      p.annotations![0].a.entityId = '../outside';
    },
    (p) => {
      p.annotations![0].a.kind = 'intersection' as never;
    },
    (p) => {
      p.annotations![0].a.topology = '';
    },
    (p) => {
      p.annotations!.push(structuredClone(p.annotations![0]));
    },
    (p) => {
      p.annotations![0].id = p.entities[0].id;
    },
    (p) => {
      p.annotations![0].textHeight = 0;
    },
    (p) => {
      p.annotations![0].offsetX = Infinity;
    },
    (p) => {
      p.annotations![0].includeInExport = 'false' as never;
    },
    (p) => {
      p.entities[0].label = { visible: true, offsetX: 1e12, offsetY: 0, textHeight: 0.8 };
    },
  ];
  for (const change of mutations) {
    const invalid = structuredClone(project);
    change(invalid);
    assert.throws(() => serializeProject(invalid));
    assert.throws(() => exportDxf(invalid));
  }
  for (const schemaVersion of [1, 2, 3] as const)
    assert.throws(() => validateProject({ ...project, schemaVersion }), /schema version 4/);
  assert.equal(
    serializeProject(parseProject(serializeProject(project))),
    serializeProject(project),
  );
});
test('annotation placement and measurement retain units without relabeling or scaling source XYZ', () => {
  for (const units of ['meters', 'feet', 'us-survey-feet'] as const) {
    const project = fixture();
    project.units = units;
    project.annotations = [
      createAnnotation(project, 'dimension', control(project, 0), control(project, 1)),
    ];
    const geometry = annotationGeometry(project, project.annotations[0]);
    assert.equal(
      geometry.text,
      `100 ${units === 'meters' ? 'm' : units === 'feet' ? 'ft' : 'ftUS'} (XY)`,
    );
    close(geometry.a.x, 2000000.25);
    close(geometry.b.z, 102);
    assert.deepEqual(parseProject(serializeProject(project)), project);
  }
});
