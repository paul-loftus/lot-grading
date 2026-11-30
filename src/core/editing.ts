import { arcFromBulge, entityBounds } from './geometry';
import { validateProject } from './project';
import type { DrawingEntity, Point, Project } from './types';
import { assertLayerEditable, editableEntities, layerIndex } from './layers';

function proposed(project: Project, id: string): DrawingEntity {
  const entity = project.entities.find((item) => item.id === id);
  if (!entity) throw new Error('Choose proposed geometry. Reference geometry is locked.');
  assertLayerEditable(project, entity.layer);
  return entity;
}
function checked(project: Project, entity: DrawingEntity): DrawingEntity {
  const result = validateProject({
    ...project,
    entities: project.entities.map((item) => (item.id === entity.id ? entity : item)),
  });
  return result.entities.find((item) => item.id === entity.id)!;
}
function vertexIndex(entity: DrawingEntity, index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= entity.points.length)
    throw new Error('Choose a valid vertex.');
}

/** Plan grip edits keep supplied Z and outgoing circular sweeps. */
export function moveVertex(
  project: Project,
  id: string,
  index: number,
  point: Pick<Point, 'x' | 'y'>,
): DrawingEntity {
  const entity = structuredClone(proposed(project, id));
  vertexIndex(entity, index);
  entity.points[index] = { ...entity.points[index], x: point.x, y: point.y };
  return checked(project, entity);
}

/** Split the selected segment at its actual midpoint, retaining its exact circle and interpolated Z. */
export function insertMidpoint(project: Project, id: string, segment: number): DrawingEntity {
  const entity = structuredClone(proposed(project, id));
  const count = entity.kind === 'point' ? 0 : entity.points.length - (entity.closed ? 0 : 1);
  if (!Number.isInteger(segment) || segment < 0 || segment >= count)
    throw new Error('Choose a segment with an outgoing edge.');
  const a = entity.points[segment],
    b = entity.points[(segment + 1) % entity.points.length];
  if (a.x === b.x && a.y === b.y) throw new Error('A zero-length plan segment cannot be split.');
  const bulge = entity.bulges?.[segment] ?? 0;
  entity.points.splice(segment + 1, 0, {
    x: a.x + (b.x - a.x) / 2 + (bulge * (b.y - a.y)) / 2,
    y: a.y + (b.y - a.y) / 2 - (bulge * (b.x - a.x)) / 2,
    z: a.z + (b.z - a.z) / 2,
  });
  if (project.schemaVersion === 4) entity.topologyId = crypto.randomUUID();
  if (entity.bulges) {
    const half = Math.tan(Math.atan(bulge) / 2);
    entity.bulges.splice(segment, 1, half, half);
  }
  return checked(project, entity);
}

export function removeVertex(project: Project, id: string, index: number): DrawingEntity {
  const entity = structuredClone(proposed(project, id));
  vertexIndex(entity, index);
  if (entity.kind === 'point' || entity.points.length <= (entity.closed ? 3 : 2))
    throw new Error('Removing this vertex would leave too few vertices for the feature.');
  const previous = index === 0 ? (entity.closed ? entity.points.length - 1 : -1) : index - 1;
  if ((previous >= 0 && entity.bulges?.[previous]) || entity.bulges?.[index])
    throw new Error(
      'This vertex touches an arc. Straighten its adjacent segments before removing it.',
    );
  entity.points.splice(index, 1);
  if (project.schemaVersion === 4) entity.topologyId = crypto.randomUUID();
  entity.bulges?.splice(index, 1);
  if (entity.bulges && !entity.closed) entity.bulges[entity.bulges.length - 1] = 0;
  return checked(project, entity);
}

export function translateSelection(
  project: Project,
  ids: string[],
  dx: number,
  dy: number,
  copy = false,
): { entities: DrawingEntity[]; selection: string[] } {
  if (!ids.length) throw new Error('Select at least one proposed feature.');
  if (![dx, dy].every(Number.isFinite)) throw new Error('Enter finite X and Y displacements.');
  const selected = new Set(ids);
  const proposedIds = new Set(project.entities.map((entity) => entity.id));
  for (const id of selected)
    if (!proposedIds.has(id))
      throw new Error('Choose proposed geometry. Reference geometry is locked.');
  const layers = layerIndex(project);
  for (const entity of project.entities)
    if (selected.has(entity.id)) assertLayerEditable(project, entity.layer, layers);
  const translated = project.entities
    .filter((entity) => selected.has(entity.id))
    .map((entity) => ({
      ...structuredClone(entity),
      id: copy ? crypto.randomUUID() : entity.id,
      name: copy ? `${entity.name.slice(0, 195)} copy` : entity.name,
      points: entity.points.map((point) => ({ ...point, x: point.x + dx, y: point.y + dy })),
    }));
  const byId = new Map(translated.map((entity) => [entity.id, entity]));
  const entities = copy
    ? [...project.entities, ...translated]
    : project.entities.map((entity) => byId.get(entity.id) ?? entity);
  return {
    entities: validateProject({ ...project, entities }).entities,
    selection: translated.map((entity) => entity.id),
  };
}

/** CAD window (left→right) and crossing (right→left), tested against actual paths rather than only arc bounds. */
export function selectInBox(
  project: Project,
  a: Pick<Point, 'x' | 'y'>,
  b: Pick<Point, 'x' | 'y'>,
  isolated?: string[] | null,
): string[] {
  if (![a.x, a.y, b.x, b.y].every(Number.isFinite))
    throw new Error('Selection coordinates must be finite.');
  const minX = Math.min(a.x, b.x),
    maxX = Math.max(a.x, b.x),
    minY = Math.min(a.y, b.y),
    maxY = Math.max(a.y, b.y);
  const inside = (p: Pick<Point, 'x' | 'y'>) =>
    p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
  const straightCrosses = (p: Point, q: Point) => {
    let low = 0,
      high = 1;
    for (const [origin, delta, min, max] of [
      [p.x, q.x - p.x, minX, maxX],
      [p.y, q.y - p.y, minY, maxY],
    ]) {
      if (delta === 0) {
        if (origin < min || origin > max) return false;
      } else {
        const first = (min - origin) / delta,
          last = (max - origin) / delta;
        low = Math.max(low, Math.min(first, last));
        high = Math.min(high, Math.max(first, last));
        if (low > high) return false;
      }
    }
    return true;
  };
  const tau = 2 * Math.PI,
    positive = (angle: number) => ((angle % tau) + tau) % tau;
  return editableEntities(project, isolated)
    .filter((entity) => {
      const bounds = entityBounds(entity);
      if (a.x <= b.x)
        return (
          bounds.minX >= minX && bounds.maxX <= maxX && bounds.minY >= minY && bounds.maxY <= maxY
        );
      if (entity.points.some(inside)) return true;
      if (entity.kind === 'point') return false;
      const count = entity.points.length - (entity.closed ? 0 : 1);
      for (let i = 0; i < count; i++) {
        const start = entity.points[i],
          end = entity.points[(i + 1) % entity.points.length];
        const arc = arcFromBulge(start, end, entity.bulges?.[i] ?? 0);
        if (!arc) {
          if (straightCrosses(start, end)) return true;
          continue;
        }
        const onArc = (x: number, y: number) => {
          const angle = Math.atan2(y - arc.center.y, x - arc.center.x);
          const delta =
            arc.sweep > 0 ? positive(angle - arc.startAngle) : positive(arc.startAngle - angle);
          return inside({ x, y }) && delta <= Math.abs(arc.sweep) + 1e-10;
        };
        for (const x of [minX, maxX]) {
          const offset = x - arc.center.x,
            square = (arc.radius - Math.abs(offset)) * (arc.radius + Math.abs(offset));
          if (
            square >= 0 &&
            [arc.center.y - Math.sqrt(square), arc.center.y + Math.sqrt(square)].some((y) =>
              onArc(x, y),
            )
          )
            return true;
        }
        for (const y of [minY, maxY]) {
          const offset = y - arc.center.y,
            square = (arc.radius - Math.abs(offset)) * (arc.radius + Math.abs(offset));
          if (
            square >= 0 &&
            [arc.center.x - Math.sqrt(square), arc.center.x + Math.sqrt(square)].some((x) =>
              onArc(x, y),
            )
          )
            return true;
        }
      }
      return false;
    })
    .map((entity) => entity.id);
}
