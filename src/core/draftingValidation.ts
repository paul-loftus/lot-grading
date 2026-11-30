import { entityLabelPoint } from './annotations';
import { LAYER_PURPOSES, layerKey } from './layers';
import type { Project } from './types';

const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const number = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12;
const id = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
const name = (v: unknown): v is string =>
  typeof v === 'string' &&
  !!v.trim() &&
  v.length <= 100 &&
  !/[<>/\\":;?*|=,\u0000-\u001f\u007f]/.test(v);
function fail(message: string): never {
  throw new Error(message);
}

/** Invoked after the common project/geometry boundary has checked the original fields. */
export function validateDraftingData(project: Project): void {
  const entities = [
    ...project.entities,
    ...(project.references ?? []).flatMap((source) => source.entities),
  ];
  const present =
    project.layers !== undefined ||
    project.drafting !== undefined ||
    project.annotations !== undefined ||
    entities.some((entity) => entity.label !== undefined || entity.topologyId !== undefined);
  if (present && project.schemaVersion !== 4)
    fail('Layers, label layout and review annotations require project schema version 4.');
  if (!present) return;
  const layers = project.layers ?? [],
    keys = new Set<string>();
  if (!Array.isArray(layers) || layers.length > 10000)
    fail('Support up to 10,000 layer definitions.');
  for (const layer of layers) {
    if (!record(layer) || !name(layer.name) || keys.has(layerKey(layer.name)))
      fail('Layer definitions need valid, case-insensitively unique names.');
    keys.add(layerKey(layer.name));
    if (
      !LAYER_PURPOSES.includes(layer.purpose as never) ||
      !['visible', 'locked', 'dimmed', 'includeInExport'].every(
        (field) => typeof layer[field] === 'boolean',
      ) ||
      !Number.isInteger(layer.color) ||
      Number(layer.color) < 1 ||
      Number(layer.color) > 255
    )
      fail('Layer flags, purpose and CAD color are invalid.');
  }
  if (project.drafting !== undefined) {
    const d = project.drafting;
    if (
      !record(d) ||
      !number(d.referenceOpacity) ||
      d.referenceOpacity < 0.1 ||
      d.referenceOpacity > 1 ||
      !['all', 'reduced', 'none'].includes(d.labelDensity as string) ||
      !Number.isInteger(d.contourMajorEvery) ||
      Number(d.contourMajorEvery) < 2 ||
      Number(d.contourMajorEvery) > 100
    )
      fail('Drafting display settings are invalid.');
  }
  for (const entity of entities) {
    if (entity.topologyId !== undefined && !id(entity.topologyId))
      fail('The vertex layout identity is invalid.');
    if (entity.label !== undefined) {
      const label = entity.label;
      if (
        !record(label) ||
        typeof label.visible !== 'boolean' ||
        !number(label.offsetX) ||
        !number(label.offsetY) ||
        !number(label.textHeight) ||
        label.textHeight <= 0 ||
        label.textHeight > 10000
      )
        fail('Feature label placement or text height is invalid.');
      const point = entityLabelPoint(project, entity);
      if (![point.x, point.y].every(number))
        fail('The feature label extends outside the supported coordinate range.');
    }
  }
  const annotations = project.annotations ?? [],
    used = new Set(entities.map((entity) => entity.id));
  if (!Array.isArray(annotations) || annotations.length > 1000)
    fail('Support up to 1,000 review annotations.');
  for (const annotation of annotations) {
    if (!record(annotation) || !id(annotation.id) || used.has(annotation.id))
      fail('Annotation IDs must be valid and unique.');
    used.add(annotation.id);
    if (
      !['grade', 'dimension'].includes(annotation.kind as string) ||
      !name(annotation.layer) ||
      !number(annotation.offsetX) ||
      !number(annotation.offsetY) ||
      !number(annotation.textHeight) ||
      annotation.textHeight <= 0 ||
      annotation.textHeight > 10000 ||
      typeof annotation.includeInExport !== 'boolean'
    )
      fail('Review annotation settings are invalid.');
    for (const control of [annotation.a, annotation.b])
      if (
        !record(control) ||
        !id(control.entityId) ||
        !id(control.topology) ||
        !['vertex', 'midpoint', 'center'].includes(control.kind as string) ||
        !Number.isInteger(control.index) ||
        Number(control.index) < 0 ||
        Number(control.index) >= 200000
      )
        fail('Review annotation controls are invalid.');
  }
}
