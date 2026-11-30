import type { DrawingEntity, DrawingLayer, LayerPurpose, Project } from './types';

export const layerKey = (name: string) => name.toUpperCase();
export const LAYER_PURPOSES: LayerPurpose[] = [
  'survey',
  'existing',
  'proposed',
  'building',
  'checks',
];
const defaultColors = new Map([
  ['FG-CONTOUR', 3],
  ['FG-CONT-MAJOR', 3],
  ['FG-CONT-MINOR', 8],
  ['LOT-BOUNDARY', 6],
  ['BUILDING', 4],
  ['FG-SPOT', 2],
]);
export const defaultLayerColor = (name: string, insensitive = true) =>
  defaultColors.get(insensitive ? layerKey(name) : name) ?? 7;
const cssColors = new Map([
  [1, '#b43b36'],
  [2, '#946300'],
  [3, '#247047'],
  [4, '#087d8c'],
  [5, '#215d9e'],
  [6, '#89418e'],
  [7, '#344556'],
  [8, '#77818a'],
  [9, '#8d969f'],
]);
export const colorCss = (color: number): string => cssColors.get(color) ?? '#465f76';
export function layerIndex(project: Project): Map<string, DrawingLayer> {
  return new Map((project.layers ?? []).map((layer) => [layerKey(layer.name), layer]));
}
export function layerState(
  project: Project,
  name: string,
  index = layerIndex(project),
): DrawingLayer {
  return (
    index.get(layerKey(name)) ?? {
      name,
      purpose: 'proposed',
      visible: true,
      locked: false,
      dimmed: false,
      includeInExport: true,
      color: defaultLayerColor(name),
    }
  );
}
export function isLayerVisible(
  project: Project,
  name: string,
  isolated?: string[] | null,
  index = layerIndex(project),
): boolean {
  return (
    layerState(project, name, index).visible && (!isolated || isolated.includes(layerKey(name)))
  );
}
export function isLayerEditable(
  project: Project,
  name: string,
  isolated?: string[] | null,
  index = layerIndex(project),
): boolean {
  return isLayerVisible(project, name, isolated, index) && !layerState(project, name, index).locked;
}
export function assertLayerEditable(
  project: Project,
  name: string,
  index = layerIndex(project),
): void {
  if (!isLayerEditable(project, name, null, index))
    throw new Error(`Layer “${name}” is hidden or locked. Show and unlock it before editing.`);
}
export function editableEntities(project: Project, isolated?: string[] | null): DrawingEntity[] {
  const settings = layerIndex(project),
    only = isolated ? new Set(isolated) : null;
  return project.entities.filter((entity) => {
    const key = layerKey(entity.layer),
      state = settings.get(key);
    return state?.visible !== false && !state?.locked && (!only || only.has(key));
  });
}
export function drawingLayers(
  project: Project,
): (DrawingLayer & { proposed: number; reference: number; annotations: number })[] {
  const index = layerIndex(project);
  const rows = new Map<
    string,
    DrawingLayer & { proposed: number; reference: number; annotations: number }
  >();
  const add = (name: string, purpose: LayerPurpose) => {
    const key = layerKey(name);
    if (!rows.has(key))
      rows.set(key, {
        ...layerState(project, name, index),
        purpose,
        proposed: 0,
        reference: 0,
        annotations: 0,
      });
    return rows.get(key)!;
  };
  for (const entity of project.entities)
    add(entity.layer, entity.kind === 'building' ? 'building' : 'proposed').proposed++;
  for (const source of project.references ?? [])
    for (const entity of source.entities)
      add(entity.layer, source.format === 'points' ? 'survey' : 'existing').reference++;
  for (const annotation of project.annotations ?? []) add(annotation.layer, 'checks').annotations++;
  for (const layer of project.layers ?? []) {
    const row = add(layer.name, layer.purpose);
    Object.assign(row, layer);
  }
  return [...rows.values()].sort(
    (a, b) =>
      LAYER_PURPOSES.indexOf(a.purpose) - LAYER_PURPOSES.indexOf(b.purpose) ||
      a.name.localeCompare(b.name),
  );
}
export function patchLayer(
  project: Project,
  name: string,
  changes: Partial<DrawingLayer>,
): Project {
  const previous =
    drawingLayers(project).find((layer) => layerKey(layer.name) === layerKey(name)) ??
    layerState(project, name);
  const next: DrawingLayer = {
    name: previous.name,
    purpose: previous.purpose,
    visible: previous.visible,
    locked: previous.locked,
    dimmed: previous.dimmed,
    includeInExport: previous.includeInExport,
    color: previous.color,
    ...changes,
  };
  return {
    ...project,
    schemaVersion: 4,
    layers: [
      ...(project.layers ?? []).filter((layer) => layerKey(layer.name) !== layerKey(name)),
      next,
    ],
  };
}
export const draftingSettings = (project: Project) =>
  project.drafting ?? { referenceOpacity: 0.7, labelDensity: 'all' as const, contourMajorEvery: 5 };
export function isMajorContour(project: Project, entity: DrawingEntity): boolean {
  if (entity.kind !== 'contour') return false;
  const every = draftingSettings(project).contourMajorEvery,
    step = project.settings.contourInterval;
  const interval = entity.points[0].z / step,
    nearest = Math.round(interval);
  return Math.abs(interval - nearest) <= 1e-8 && nearest % every === 0;
}
