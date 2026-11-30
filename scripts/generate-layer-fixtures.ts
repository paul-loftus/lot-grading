import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createProject, serializeProject } from '../src/core/project';
import { createAnnotation, controlFromSnap } from '../src/core/annotations';
import { patchLayer } from '../src/core/layers';
import { importReference, previewPoints, readPointTable, readSource } from '../src/core/import';
import { exportDxf } from '../src/core/dxf';

const output = resolve(import.meta.dirname, '../tests/.generated');
await mkdir(output, { recursive: true });
for (const units of ['meters', 'feet', 'us-survey-feet'] as const) {
  let project = createProject('Layer and review exchange', units);
  project.entities = [
    {
      id: 'driveway',
      kind: 'polyline',
      name: 'Driveway',
      layer: 'FG',
      closed: false,
      points: [
        { x: 2000000.25, y: 5000000.75, z: 100 },
        { x: 2000100.25, y: 5000000.75, z: 102 },
      ],
    },
    {
      id: 'major',
      kind: 'contour',
      name: 'Major contour',
      layer: 'CONTOURS',
      closed: false,
      points: [
        { x: 2000000.25, y: 5000020.75, z: 100 },
        { x: 2000100.25, y: 5000020.75, z: 100 },
      ],
    },
    {
      id: 'minor',
      kind: 'contour',
      name: 'Minor contour',
      layer: 'CONTOURS',
      closed: false,
      points: [
        { x: 2000000.25, y: 5000030.75, z: 101 },
        { x: 2000100.25, y: 5000030.75, z: 101 },
      ],
    },
    {
      id: 'spot',
      kind: 'point',
      name: 'Benchmark',
      layer: 'SPOT',
      closed: false,
      points: [{ x: 2000010.25, y: 5000040.75, z: 100.375 }],
    },
    {
      id: 'excluded',
      kind: 'polyline',
      name: 'Excluded control',
      layer: 'OMIT',
      closed: false,
      points: [
        { x: 900000000, y: 900000000, z: 999 },
        { x: 900000100, y: 900000000, z: 999 },
      ],
    },
  ];
  const file = await readSource(
      'review-survey.csv',
      Buffer.from(
        '1,2000000.25,5000060.75,99.125,Survey road\n2,2000100.25,5000060.75,101.125,Survey threshold\n',
      ),
    ),
    pointFormat = {
      delimiter: ',' as const,
      header: false,
      columns: { pointNumber: 0, x: 1, y: 2, z: 3, description: 4 },
    };
  project = importReference(
    project,
    file,
    previewPoints(readPointTable(file.text, ','), pointFormat),
    {
      format: 'points',
      units,
      context: { horizontal: 'Synthetic local controls', vertical: 'Synthetic benchmark' },
      pointFormat,
      acceptIssues: false,
      alignment: { object: 0, vertex: 0, confirmed: true },
    },
  );
  project.references![0].includeInExport = true;
  project = patchLayer(project, 'FG', { locked: true, color: 5 });
  project = patchLayer(project, 'CONTOURS', { visible: false, color: 3 });
  project = patchLayer(project, 'SURVEY-POINTS', {
    visible: false,
    locked: true,
    color: 8,
    purpose: 'survey',
  });
  project = patchLayer(project, 'OMIT', { includeInExport: false });
  project = patchLayer(project, 'EMPTY-CHECKS', { color: 6, purpose: 'checks' });
  project.drafting = { labelDensity: 'none', referenceOpacity: 0.25, contourMajorEvery: 5 };
  project.entities = project.entities.map((entity) =>
    entity.id === 'spot'
      ? { ...entity, label: { visible: true, offsetX: 12.5, offsetY: -3.75, textHeight: 1.25 } }
      : entity.id === 'major'
        ? {
            ...entity,
            label: {
              visible: true,
              offsetX: 10,
              offsetY: 5,
              textHeight: units === 'meters' ? 0.25 : 0.8,
            },
          }
        : entity,
  );
  const a = controlFromSnap(project, 'driveway:vertex:0')!,
    b = controlFromSnap(project, 'driveway:vertex:1')!;
  project.annotations = [
    { ...createAnnotation(project, 'grade', a, b), id: 'grade-note', offsetX: 0, offsetY: 8 },
    {
      ...createAnnotation(project, 'dimension', a, b),
      id: 'dimension-note',
      offsetX: 10.5,
      offsetY: -6,
    },
  ];
  await writeFile(resolve(output, `layer-review-${units}.lotgrade`), serializeProject(project));
  await writeFile(resolve(output, `layer-review-${units}.dxf`), exportDxf(project));
}
console.log(
  'Generated layered, annotated CAD fixtures with separate display/export scope in all supported units.',
);
