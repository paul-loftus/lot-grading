import { arcFromBulge } from './geometry';
import { gradeNumber, gradePercent, measureGrade } from './grade';
import { layerKey } from './layers';
import {
  UNIT_SYMBOLS,
  type AnnotationControl,
  type DrawingEntity,
  type Point,
  type Project,
  type ReviewAnnotation,
} from './types';

export const annotationHeight = (project: Project) => (project.units === 'meters' ? 0.25 : 0.8);
export const topologyKey = (entity: DrawingEntity) =>
  entity.topologyId ?? `legacy-${entity.points.length}-${entity.closed ? 1 : 0}`;
export function controlFromSnap(project: Project, key: string): AnnotationControl | null {
  const match = /^([a-zA-Z0-9_-]+):(?:(vertex):(\d+)|(segment):(\d+):(midpoint|center))$/.exec(key);
  if (!match) return null;
  const entity = [
    ...project.entities,
    ...(project.references ?? []).flatMap((source) => source.entities),
  ].find((item) => item.id === match[1]);
  if (!entity) return null;
  return {
    entityId: entity.id,
    kind: match[2] ? 'vertex' : (match[6] as 'midpoint' | 'center'),
    index: Number(match[3] ?? match[5]),
    topology: topologyKey(entity),
  };
}
export function resolveControl(
  entities: Map<string, DrawingEntity>,
  control: AnnotationControl,
): Point {
  const entity = entities.get(control.entityId);
  if (!entity)
    throw new Error(
      'A source control was deleted or its reference was removed. Recreate or delete this annotation.',
    );
  if (topologyKey(entity) !== control.topology)
    throw new Error('The source vertex layout changed. Recreate or delete this annotation.');
  const start = entity.points[control.index];
  if (!start) throw new Error('The source vertex is no longer available.');
  if (control.kind === 'vertex') return { ...start };
  if (entity.kind === 'point' || (!entity.closed && control.index >= entity.points.length - 1))
    throw new Error('The source segment is no longer available.');
  const end = entity.points[(control.index + 1) % entity.points.length],
    bulge = entity.bulges?.[control.index] ?? 0;
  if (control.kind === 'center') {
    const arc = arcFromBulge(start, end, bulge);
    if (!arc) throw new Error('The source segment no longer has an arc center.');
    return arc.center;
  }
  return {
    x: start.x + (end.x - start.x) / 2 + (bulge * (end.y - start.y)) / 2,
    y: start.y + (end.y - start.y) / 2 - (bulge * (end.x - start.x)) / 2,
    z: start.z + (end.z - start.z) / 2,
  };
}
export interface AnnotationGeometry {
  a: Point;
  b: Point;
  position: Point;
  text: string;
  lines: [Point, Point][];
}
export function annotationGeometry(
  project: Project,
  annotation: ReviewAnnotation,
  entities = new Map(
    [...project.entities, ...(project.references ?? []).flatMap((source) => source.entities)].map(
      (entity) => [entity.id, entity],
    ),
  ),
): AnnotationGeometry {
  const a = resolveControl(entities, annotation.a),
    b = resolveControl(entities, annotation.b),
    m = measureGrade(a, b);
  if (m.horizontal === 0)
    throw new Error(
      'The controls have no horizontal separation. Recreate or delete this annotation.',
    );
  const position = {
    x: a.x + (b.x - a.x) / 2 + annotation.offsetX,
    y: a.y + (b.y - a.y) / 2 + annotation.offsetY,
    z: a.z,
  };
  if (![position.x, position.y].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e12))
    throw new Error('The annotation position is outside the coordinate range.');
  const lines: [Point, Point][] = [];
  let text: string;
  if (annotation.kind === 'dimension') {
    const nx = -(b.y - a.y) / m.horizontal,
      ny = (b.x - a.x) / m.horizontal,
      offset = annotation.offsetX * nx + annotation.offsetY * ny;
    const first = { x: a.x + nx * offset, y: a.y + ny * offset, z: a.z },
      last = { x: b.x + nx * offset, y: b.y + ny * offset, z: a.z };
    lines.push([{ ...a, z: a.z }, first], [first, last], [{ ...b, z: a.z }, last]);
    const tick = annotation.textHeight * 0.5;
    for (const point of [first, last])
      lines.push([
        { x: point.x - tick, y: point.y - tick, z: a.z },
        { x: point.x + tick, y: point.y + tick, z: a.z },
      ]);
    text = `${gradeNumber(m.horizontal)} ${UNIT_SYMBOLS[project.units]} (XY)`;
  } else {
    text = `A->B ${gradePercent(m)}`;
    const from = m.downhill === 'a-to-b' ? a : b,
      to = m.downhill === 'a-to-b' ? b : a;
    if (m.downhill) {
      const tip = { x: from.x + (to.x - from.x) * 0.7, y: from.y + (to.y - from.y) * 0.7, z: a.z },
        tail = { x: from.x + (to.x - from.x) * 0.3, y: from.y + (to.y - from.y) * 0.3, z: a.z };
      lines.push([tail, tip]);
      const ux = (to.x - from.x) / m.horizontal,
        uy = (to.y - from.y) / m.horizontal,
        size = annotation.textHeight * 1.5;
      for (const sign of [-1, 1])
        lines.push([
          tip,
          {
            x: tip.x - size * ux + (sign * size * uy) / 2,
            y: tip.y - size * uy - (sign * size * ux) / 2,
            z: a.z,
          },
        ]);
    }
  }
  if (
    lines
      .flat()
      .some(
        (point) =>
          ![point.x, point.y, point.z].every(
            (value) => Number.isFinite(value) && Math.abs(value) <= 1e12,
          ),
      )
  )
    throw new Error('Annotation linework extends outside the supported coordinate range.');
  return { a, b, position, text, lines };
}
export function createAnnotation(
  project: Project,
  kind: ReviewAnnotation['kind'],
  a: AnnotationControl,
  b: AnnotationControl,
): ReviewAnnotation {
  const entities = new Map(
    [...project.entities, ...(project.references ?? []).flatMap((source) => source.entities)].map(
      (entity) => [entity.id, entity],
    ),
  );
  const first = resolveControl(entities, a),
    last = resolveControl(entities, b),
    run = Math.hypot(last.x - first.x, last.y - first.y),
    height = annotationHeight(project);
  if (!run) throw new Error('Choose two controls with horizontal separation.');
  const normal = kind === 'dimension' ? -10 : 5;
  const annotation: ReviewAnnotation = {
    id: crypto.randomUUID(),
    kind,
    layer: kind === 'grade' ? 'CHECK-GRADE' : 'CHECK-DIMS',
    a: structuredClone(a),
    b: structuredClone(b),
    offsetX: (-(last.y - first.y) / run) * height * normal || 0,
    offsetY: ((last.x - first.x) / run) * height * normal || 0,
    textHeight: height,
    includeInExport: true,
  };
  annotationGeometry(project, annotation, entities);
  return annotation;
}
export function entityLabelPoint(project: Project, entity: DrawingEntity): Point {
  const offset = entity.label ?? {
    offsetX: annotationHeight(project),
    offsetY: annotationHeight(project),
  };
  return {
    x: entity.points[0].x + offset.offsetX,
    y: entity.points[0].y + offset.offsetY,
    z: entity.points[0].z,
  };
}
export function entityLabelText(entity: DrawingEntity): string {
  return entity.kind === 'point'
    ? `${entity.name ? entity.name + ' ' : ''}${entity.points[0].z}`
    : entity.kind === 'contour'
      ? String(entity.points[0].z)
      : entity.name;
}
/** Return explicit delivery scope; view density and isolation never alter it. */
export function exportAnnotations(project: Project): ReviewAnnotation[] {
  const layers = new Map((project.layers ?? []).map((layer) => [layerKey(layer.name), layer]));
  return (project.annotations ?? []).filter(
    (annotation) =>
      annotation.includeInExport &&
      layers.get(layerKey(annotation.layer))?.includeInExport !== false,
  );
}
