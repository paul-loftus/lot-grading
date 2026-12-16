import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { exportDxf } from '../src/core/dxf';
import { serializeProject, validateProject } from '../src/core/project';
import { createShowcaseProject } from '../src/core/showcase';

const project = validateProject(createShowcaseProject());
const directory = resolve(import.meta.dirname, '../examples/Cedar-Ridge-Lot-07');
await mkdir(directory, { recursive: true });
const stem = resolve(directory, 'Cedar-Ridge-Lot-07');
await writeFile(`${stem}.lotgrade`, serializeProject(project), 'utf8');
await writeFile(`${stem}.dxf`, exportDxf(project), 'ascii');
console.log(
  `Generated Cedar Ridge: ${project.entities.length} proposed features, ${project.annotations!.length} live notes, ${project.references!.length} embedded sources.`,
);
