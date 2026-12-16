import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { format as formatSource, resolveConfig } from 'prettier';
import { createProject } from '../src/core/project';
import { exportDxf } from '../src/core/dxf';
import {
  importReference,
  previewDxf,
  previewPoints,
  readPointTable,
  readSource,
} from '../src/core/import';

// Entirely synthetic local-grid inputs. No work/client survey information is used.
let project = createProject('Synthetic survey source', 'feet');
const csv =
  'Number,Easting,Northing,Elevation,Description\n1,5000,10012,102.10,PC SW\n2,5012,10000,102.15,PC FRONT\n3,5180,10000,102.10,PC SE\n4,5180,10220,103.00,PC NE\n5,5000,10220,103.20,PC NW\n6,5176,10008,102.00,OUTLET\n7,4986,10030,102.00,BM-01\n8,5055,10000,102.15,DRIVE TIE\n';
const format = {
  delimiter: ',' as const,
  header: true,
  columns: { pointNumber: 0, x: 1, y: 2, z: 3, description: 4 },
};
const points = await readSource('cedar-ridge-survey.csv', Buffer.from(csv));
project = importReference(
  project,
  points,
  previewPoints(readPointTable(points.text, ','), format),
  {
    format: 'points',
    units: 'feet',
    pointFormat: format,
    acceptIssues: false,
    context: {
      horizontal: 'Synthetic local grid; not a georeferenced survey',
      vertical: 'Illustrative BM-01 = 102.00 ft',
    },
    alignment: { object: 0, vertex: 0, confirmed: true },
  },
);
const base = createProject('Synthetic existing conditions', 'feet');
for (let i = 0; i < 4; i++) {
  const z = 102 + i * 0.5;
  base.entities.push({
    id: `existing-contour-${i}`,
    kind: 'contour',
    name: `EG ${z}`,
    layer: 'EG-CONTOURS',
    closed: false,
    points: [
      [0, 20 + i * 46],
      [50, 30 + i * 46],
      [100, 19 + i * 46],
      [180, 33 + i * 46],
    ].map(([x, y]) => ({ x: 5000 + x, y: 10000 + y, z })),
  });
}
const dxf = await readSource('cedar-ridge-existing.dxf', Buffer.from(exportDxf(base), 'ascii'));
project = importReference(project, dxf, previewDxf(dxf.text), {
  format: 'dxf',
  units: 'feet',
  acceptIssues: false,
  context: project.coordinateContext!,
  alignment: { object: 0, vertex: 0, confirmed: true },
});
for (const [index, source] of project.references!.entries()) {
  source.id = index === 0 ? 'cedar-survey' : 'cedar-existing';
  source.importedAt = '2026-12-11T12:00:00.000Z';
  source.includeInExport = true;
  source.entities.forEach((entity, i) => {
    entity.id = `${source.id}-${i + 1}`;
    entity.label = { visible: index === 0, offsetX: 2, offsetY: 2, textHeight: 0.75 };
    if (index === 0) entity.name = source.records[i].description ?? '';
    source.records[i].entityId = entity.id;
  });
  source.alignment.objectId = source.entities[0].id;
}
const output = new URL('../src/core/showcase-references.json', import.meta.url);
await writeFile(
  output,
  await formatSource(JSON.stringify(project.references), {
    ...(await resolveConfig(fileURLToPath(output))),
    parser: 'json',
  }),
);
console.log('Generated synthetic, byte-preserved CSV and DXF showcase sources.');
