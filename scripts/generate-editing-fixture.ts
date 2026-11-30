import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { insertMidpoint, moveVertex, removeVertex, translateSelection } from '../src/core/editing';
import { exportDxf } from '../src/core/dxf';
import { createProject, serializeProject } from '../src/core/project';

const project = createProject('Geometry editing exchange');
project.schemaVersion = 2;
project.entities = [
  {
    id: 'curve',
    name: 'Curve',
    kind: 'polyline',
    layer: 'CURVE',
    closed: false,
    points: [
      { x: -10, y: 0, z: 100 },
      { x: 10, y: 0, z: 100 },
    ],
    bulges: [-1, 0],
  },
  {
    id: 'driveway',
    name: 'Driveway',
    kind: 'polyline',
    layer: 'FG',
    closed: false,
    points: [
      { x: 0, y: 20, z: 100 },
      { x: 100, y: 20, z: 102 },
      { x: 150, y: 20, z: 101 },
    ],
  },
];
const replace = (entity: (typeof project.entities)[number]) => {
  project.entities = project.entities.map((item) => (item.id === entity.id ? entity : item));
};
replace(insertMidpoint(project, 'curve', 0));
replace(insertMidpoint(project, 'driveway', 0));
replace(moveVertex(project, 'driveway', 1, { x: 50, y: 30 }));
replace(removeVertex(project, 'driveway', 2));
project.entities = translateSelection(
  project,
  ['curve', 'driveway'],
  2000000.25,
  5000000.75,
).entities;
project.entities = translateSelection(project, ['curve', 'driveway'], 200, 0, true).entities;
const output = resolve(import.meta.dirname, '../tests/.generated');
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'edited-geometry.lotgrade'), serializeProject(project));
await writeFile(resolve(output, 'edited-geometry.dxf'), exportDxf(project));
console.log(
  'Generated grip/midpoint/removal/group-edit geometry for independent CAD verification.',
);
