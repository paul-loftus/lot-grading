import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import type { DrawingEntity, Point, Project } from '../core/types';
import { LAYERS } from '../core/types';
import {
  bulgeThroughPoint,
  entityBounds,
  entitySignedArea,
  entitySvgPath,
  validateEntityCurves,
} from '../core/geometry';
import { buildSnapIndex, findSnapTargets, snapPlacement } from '../core/snapping';
import type { SnapTarget } from '../core/snapping';
import { visibleEntities } from '../core/references';
import type { GradeControl, GradeOverlay } from '../core/grade';
import { validateGradePoint } from '../core/grade';
import { GradeOverlayGraphic } from './GradeOverlay';
import { AnnotationOverlay } from './AnnotationOverlay';
import { annotationGeometry, entityLabelPoint, entityLabelText } from '../core/annotations';
import {
  colorCss,
  draftingSettings,
  editableEntities,
  isLayerEditable,
  isLayerVisible,
  isMajorContour,
  layerState,
  layerIndex,
} from '../core/layers';
import { layoutLabels, type LabelCandidate } from '../core/labelLayout';

export type DrawingTool =
  | 'select'
  | 'pan'
  | 'polyline'
  | 'contour'
  | 'boundary'
  | 'boundary-rect'
  | 'building'
  | 'point'
  | 'grade';
export type SegmentMode = 'line' | 'arc';
export interface CanvasHandle {
  finish: () => void;
  cancel: () => void;
  cancelGesture: () => void;
  fit: () => void;
  place: (point: Point) => void;
}
interface DrawingCanvasProps {
  project: Project;
  isolatedLayers: string[] | null;
  drawingLayer: string | null;
  selectedAnnotationId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onMoveLabel: (id: string, position: Point) => void;
  onMoveAnnotation: (id: string, position: Point) => void;
  tool: DrawingTool;
  segmentMode: SegmentMode;
  elevation: number;
  objectSnaps: boolean;
  matchSnapElevation: boolean;
  intersectionSnaps: boolean;
  onElevationChange: (elevation: number) => void;
  onAnchorChange: (point: Point | null) => void;
  selectedIds: string[];
  onSelect: (id: string | null, additive?: boolean) => void;
  onBoxSelect: (a: Point, b: Point, additive: boolean) => void;
  onCreate: (entity: DrawingEntity) => boolean;
  onMove: (ids: string[], dx: number, dy: number) => void;
  onMoveVertex: (id: string, index: number, point: Point) => void;
  onViewChange: (view: Project['view']) => void;
  onCursorChange: (point: Point | null) => void;
  onDraftChange: (count: number, pendingArc?: boolean) => void;
  onGradePick: (control: GradeControl) => void;
  gradeOverlay: GradeOverlay | null;
}

const COLORS: Record<DrawingEntity['kind'], string> = {
  polyline: '#697c87',
  contour: '#946a46',
  boundary: '#305b4b',
  building: '#53777b',
  point: '#a16549',
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const DrawingCanvas = forwardRef<CanvasHandle, DrawingCanvasProps>(function DrawingCanvas(
  {
    project,
    isolatedLayers,
    drawingLayer,
    selectedAnnotationId,
    onSelectAnnotation,
    onMoveLabel,
    onMoveAnnotation,
    tool,
    segmentMode,
    elevation,
    objectSnaps,
    matchSnapElevation,
    intersectionSnaps,
    onElevationChange,
    onAnchorChange,
    selectedIds,
    onSelect,
    onBoxSelect,
    onCreate,
    onMove,
    onMoveVertex,
    onViewChange,
    onCursorChange,
    onDraftChange,
    onGradePick,
    gradeOverlay,
  },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1000, height: 700 });
  const [draft, setDraft] = useState<Point[]>([]);
  const [draftBulges, setDraftBulges] = useState<number[]>([]);
  const [arcThrough, setArcThrough] = useState<Point | null>(null);
  const [drawingError, setDrawingError] = useState<string | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [snapTargets, setSnapTargets] = useState<SnapTarget[]>([]);
  const [snapChoice, setSnapChoice] = useState(0);
  const [suspendSnaps, setSuspendSnaps] = useState(false);
  const activeSnap =
    (objectSnaps || tool === 'grade') && (!suspendSnaps || tool === 'grade')
      ? snapTargets[snapChoice]
      : undefined;
  const [spaceDown, setSpaceDown] = useState(false);
  const [drag, setDrag] = useState<{
    kind: 'pan' | 'entity' | 'vertex' | 'box' | 'feature-label' | 'annotation';
    x: number;
    y: number;
    view: Project['view'];
    id?: string;
    ids?: string[];
    vertex?: number;
    start?: Point;
    additive?: boolean;
  } | null>(null);
  const [movePreview, setMovePreview] = useState<{ ids: string[]; dx: number; dy: number } | null>(
    null,
  );
  const [vertexPreview, setVertexPreview] = useState<{
    id: string;
    index: number;
    point: Point;
  } | null>(null);
  const [boxPreview, setBoxPreview] = useState<{ a: Point; b: Point } | null>(null);
  const [labelPreview, setLabelPreview] = useState<{
    kind: 'feature' | 'annotation';
    id: string;
    point: Point;
  } | null>(null);
  const [transientView, setTransientView] = useState<Project['view'] | null>(null);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestViewChange = useRef(onViewChange);
  latestViewChange.current = onViewChange;
  const view = transientView ?? project.view;
  const placementAnchor = arcThrough ?? draft.at(-1) ?? null;
  const displayEntities = useMemo(
    () => visibleEntities(project, isolatedLayers),
    [project.entities, project.references, project.layers, isolatedLayers],
  );
  const designIds = useMemo(
    () => new Set(project.entities.map((entity) => entity.id)),
    [project.entities],
  );
  const styles = useMemo(() => layerIndex(project), [project.layers]);
  const editableIds = useMemo(
    () => new Set(editableEntities(project, isolatedLayers).map((entity) => entity.id)),
    [project.entities, project.layers, isolatedLayers],
  );
  const annotationRows = useMemo(() => {
    const entities = new Map(
      [...project.entities, ...(project.references ?? []).flatMap((source) => source.entities)].map(
        (entity) => [entity.id, entity],
      ),
    );
    return (project.annotations ?? [])
      .filter((annotation) => isLayerVisible(project, annotation.layer, isolatedLayers, styles))
      .flatMap((annotation) => {
        try {
          return [{ annotation, geometry: annotationGeometry(project, annotation, entities) }];
        } catch {
          return [];
        }
      });
  }, [
    project.entities,
    project.references,
    project.annotations,
    project.layers,
    project.units,
    isolatedLayers,
  ]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const movingSet = useMemo(() => new Set(movePreview?.ids ?? []), [movePreview?.ids]);
  useEffect(() => onAnchorChange(placementAnchor), [placementAnchor, project.id]);
  const snapIndex = useMemo(
    () =>
      buildSnapIndex([
        ...displayEntities,
        ...(draft.length
          ? [
              {
                id: 'current-draft',
                kind: 'polyline' as const,
                name: 'Current path',
                layer: '0',
                points:
                  tool === 'contour' ? draft.map((point) => ({ ...point, z: elevation })) : draft,
                bulges: draftBulges,
                closed: false,
              },
            ]
          : []),
      ]),
    [displayEntities, draft, draftBulges, tool, elevation],
  );
  const screen = (p: Pick<Point, 'x' | 'y'>) => ({
    x: (p.x - view.centerX) * view.scale + size.width / 2,
    y: size.height / 2 - (p.y - view.centerY) * view.scale,
  });
  const world = (clientX: number, clientY: number, snap = true): Point => {
    const bounds = host.current?.getBoundingClientRect();
    let x = (clientX - (bounds?.left ?? 0) - size.width / 2) / view.scale + view.centerX;
    let y = (size.height / 2 - clientY + (bounds?.top ?? 0)) / view.scale + view.centerY;
    if (snap && project.settings.snapToGrid) {
      const step = project.settings.gridSize;
      x = Math.round(x / step) * step;
      y = Math.round(y / step) * step;
    }
    return { x, y, z: elevation };
  };
  const cancelGesture = () => {
    setDrag(null);
    setMovePreview(null);
    setVertexPreview(null);
    setBoxPreview(null);
    setLabelPreview(null);
    if (drag?.kind === 'pan') setTransientView(null);
    setHover(null);
    setSnapTargets([]);
    setSnapChoice(0);
  };
  const clearDraft = () => {
    cancelGesture();
    setDraft([]);
    setDraftBulges([]);
    setArcThrough(null);
    setDrawingError(null);
    setHover(null);
    setSnapTargets([]);
    setSnapChoice(0);
    onDraftChange(0);
  };
  const create = (
    points: Point[],
    kind: DrawingEntity['kind'],
    closed: boolean,
    bulges: number[] = [],
  ) => {
    if (kind === 'contour') points = points.map((point) => ({ ...point, z: elevation }));
    const labels = {
      polyline: 'Line',
      contour: 'Contour',
      boundary: 'Lot boundary',
      building: 'Building',
      point: 'Spot elevation',
    };
    const count = project.entities.filter((entity) => entity.kind === kind).length + 1;
    const entity: DrawingEntity = {
      id: crypto.randomUUID(),
      kind,
      name: `${labels[kind]} ${count}`,
      points,
      closed,
      layer: drawingLayer ?? LAYERS[kind],
      ...(bulges.some(Boolean) ? { bulges } : {}),
    };
    try {
      validateEntityCurves(entity);
      if (closed && Math.abs(entitySignedArea(entity)) < 1e-9) {
        setDrawingError('The boundary must enclose an area. Add another corner or curve.');
        return;
      }
    } catch (error) {
      setDrawingError(error instanceof Error ? error.message : 'This curve could not be created.');
      return;
    }
    if (!onCreate(entity)) {
      setDrawingError(
        'The feature could not be committed. Check the drawing layer and validation message.',
      );
      return;
    }
    onSelect(null);
    clearDraft();
  };
  const finish = () => {
    if (arcThrough) {
      setDrawingError(
        'Choose the arc endpoint before finishing, or switch to Line to discard the pending through point.',
      );
      return;
    }
    const closed = tool === 'boundary';
    if (draft.length >= (closed ? 3 : 2) && ['polyline', 'contour', 'boundary'].includes(tool)) {
      create(draft, tool as 'polyline' | 'contour' | 'boundary', closed, draftBulges);
    }
  };
  const fit = () => {
    if (!displayEntities.length && !annotationRows.length) {
      setTransientView(null);
      onViewChange({ centerX: 0, centerY: 0, scale: 8 });
      return;
    }
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const entity of displayEntities) {
      const bounds = entityBounds(entity);
      minX = Math.min(minX, bounds.minX);
      maxX = Math.max(maxX, bounds.maxX);
      minY = Math.min(minY, bounds.minY);
      maxY = Math.max(maxY, bounds.maxY);
      if (entity.label?.visible && draftingSettings(project).labelDensity !== 'none') {
        const point = entityLabelPoint(project, entity);
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
    }
    for (const { geometry } of annotationRows)
      for (const point of [
        ...(draftingSettings(project).labelDensity !== 'none' ? [geometry.position] : []),
        ...geometry.lines.flat(),
      ]) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
    if (![minX, minY, maxX, maxY].every(Number.isFinite)) {
      setTransientView(null);
      return;
    }
    const scale = Math.min(
      (size.width - 160) / Math.max(maxX - minX, 10),
      (size.height - 160) / Math.max(maxY - minY, 10),
    );
    setTransientView(null);
    onViewChange({
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
      scale: Math.max(0.00001, Math.min(1000, scale)),
    });
  };
  useImperativeHandle(ref, () => ({
    finish,
    cancel: clearDraft,
    cancelGesture,
    fit,
    place: (point) => {
      setSnapTargets([]);
      setHover(point);
      onCursorChange(point);
      placePoint(point, true);
    },
  }));
  useEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setSize({ width, height });
    });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    clearDraft();
  }, [tool, project.id]);
  useEffect(() => {
    // Switching segment types preserves completed segments, not an unfinished bend.
    setArcThrough(null);
    setDrawingError(null);
    onDraftChange(draft.length, false);
  }, [segmentMode]);
  useEffect(
    () => () => {
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
    },
    [],
  );
  useEffect(() => {
    setTransientView(null);
  }, [project.id]);
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === 'Alt' && tool !== 'grade') {
        setSuspendSnaps(true);
        setSnapTargets([]);
      }
      if ((event.target as HTMLElement).closest('input, textarea, select, form, [contenteditable]'))
        return;
      if (event.code === 'Space') {
        event.preventDefault();
        setSpaceDown(true);
      }
      if (event.key === 'Tab' && activeSnap && snapTargets.length > 1) {
        event.preventDefault();
        const index =
          (snapChoice + (event.shiftKey ? snapTargets.length - 1 : 1)) % snapTargets.length;
        setSnapChoice(index);
        const target = snapTargets[index];
        const gripZ =
          drag?.kind === 'vertex' && drag.id && drag.vertex !== undefined
            ? project.entities.find((entity) => entity.id === drag.id)!.points[drag.vertex].z
            : undefined;
        const point = {
          x: target.x,
          y: target.y,
          z:
            gripZ ??
            ((matchSnapElevation || tool === 'grade') && target.z !== null ? target.z : elevation),
        };
        if (gripZ !== undefined && drag?.id && drag.vertex !== undefined)
          setVertexPreview({ id: drag.id, index: drag.vertex, point });
        setHover(point);
        onCursorChange(tool === 'grade' && target.z === null ? null : point);
      }
      if (event.key === 'Escape') clearDraft();
      if (event.key === 'Enter') {
        event.preventDefault();
        finish();
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceDown(false);
      if (event.key === 'Alt') setSuspendSnaps(false);
    };
    const blur = () => {
      setSpaceDown(false);
      setSuspendSnaps(false);
      setSnapTargets([]);
      if (drag?.kind === 'pan' && transientView) onViewChange(transientView);
      setTransientView(null);
      setDrag(null);
      setMovePreview(null);
      setVertexPreview(null);
      setBoxPreview(null);
      setLabelPreview(null);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  });
  const pointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button === 1 || tool === 'pan' || spaceDown) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({ kind: 'pan', x: event.clientX, y: event.clientY, view: { ...view } });
      return;
    }
    if (event.button !== 0) return;
    event.currentTarget.focus({ preventScroll: true });
    if (tool === 'select') {
      const start = world(event.clientX, event.clientY, false);
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag({
        kind: 'box',
        x: event.clientX,
        y: event.clientY,
        view: { ...view },
        start,
        additive: event.shiftKey,
      });
      setBoxPreview({ a: start, b: start });
      return;
    }
    const raw = world(event.clientX, event.clientY, false);
    const targets =
      (objectSnaps || tool === 'grade') && (!event.altKey || tool === 'grade')
        ? findSnapTargets(snapIndex, raw, 12 / view.scale, intersectionSnaps)
        : [];
    const target = targets.find((candidate) => candidate.key === activeSnap?.key) ?? targets[0];
    try {
      if (tool === 'grade') {
        if (!target)
          throw new Error(
            'Pick an existing geometry target. A free plan location has no supplied elevation.',
          );
        if (target.z === null)
          throw new Error(
            'Intersection source elevations disagree. Pick a point or endpoint with a known elevation.',
          );
        const point = snapPlacement(target, elevation, true);
        validateGradePoint(point);
        onGradePick({ point, source: target.source, targetKey: target.key });
        setDrawingError(null);
        return;
      }
      const point = target
        ? snapPlacement(target, elevation, matchSnapElevation)
        : world(event.clientX, event.clientY);
      placePoint(point, Boolean(target), Boolean(target) && matchSnapElevation);
    } catch (error) {
      setDrawingError(error instanceof Error ? error.message : 'This snap could not be used.');
    }
  };
  const placePoint = (point: Point, exact = false, acquiredElevation = false) => {
    if (['select', 'pan', 'grade'].includes(tool)) return;
    if (Object.values(point).some((value) => !Number.isFinite(value) || Math.abs(value) > 1e12)) {
      setDrawingError('The point is outside the supported coordinate range.');
      return;
    }
    if (
      acquiredElevation &&
      draft.length === 0 &&
      (tool === 'contour' ||
        tool === 'building' ||
        tool === 'boundary-rect' ||
        (segmentMode === 'arc' && (tool === 'polyline' || tool === 'boundary')))
    )
      onElevationChange(point.z);
    if (tool === 'contour' && acquiredElevation && draft.length && point.z !== elevation) {
      setDrawingError(
        'This contour has one elevation. Turn off Match target elevation to snap XY only.',
      );
      return;
    }
    if (tool === 'point') {
      create([point], 'point', false);
      return;
    }
    if (tool === 'building' || tool === 'boundary-rect') {
      if (!draft.length) {
        setDraft([point]);
        onDraftChange(1);
      } else {
        const first = draft[0];
        if (acquiredElevation && point.z !== first.z) {
          setDrawingError(
            'This rectangle uses one drawing elevation. Turn off Match target elevation to snap XY only.',
          );
          return;
        }
        if (Math.abs(first.x - point.x) < 1e-9 || Math.abs(first.y - point.y) < 1e-9) return;
        create(
          [
            first,
            { x: point.x, y: first.y, z: elevation },
            point,
            { x: first.x, y: point.y, z: elevation },
          ],
          tool === 'building' ? 'building' : 'boundary',
          true,
        );
      }
      return;
    }
    if (draft.length && distance(draft[draft.length - 1], point) < 1e-9) return;
    if (['polyline', 'contour', 'boundary'].includes(tool)) {
      const hasArc = draftBulges.some(Boolean);
      if (
        tool !== 'contour' &&
        (segmentMode === 'arc' || hasArc) &&
        draft.some((vertex) => vertex.z !== point.z)
      ) {
        setDrawingError(
          `Curved paths need one elevation. Set Drawing elevation to ${draft[0].z}, or finish this line before starting an arc.`,
        );
        return;
      }
      if (segmentMode === 'arc' && draft.length) {
        if (!arcThrough) {
          setArcThrough(point);
          setDrawingError(null);
          onDraftChange(draft.length, true);
          return;
        }
        const closing =
          tool === 'boundary' &&
          draft.length >= 3 &&
          distance(draft[0], point) < (exact ? 1e-9 : 12 / view.scale);
        const end = closing ? draft[0] : point;
        const bulge = bulgeThroughPoint(draft.at(-1)!, arcThrough, end);
        if (bulge === null || bulge === 0) {
          setDrawingError(
            'These points do not define a circular arc. Choose a distinct endpoint away from the straight line.',
          );
          return;
        }
        const bulges = [...draftBulges];
        bulges[draft.length - 1] = bulge;
        if (closing) {
          create(draft, 'boundary', true, bulges);
        } else {
          setDraft([...draft, point]);
          setDraftBulges([...bulges, 0]);
          setArcThrough(null);
          setDrawingError(null);
          onDraftChange(draft.length + 1, false);
        }
        return;
      }
    }
    if (
      tool === 'boundary' &&
      draft.length >= 3 &&
      distance(draft[0], point) < (exact ? 1e-9 : 12 / view.scale)
    ) {
      finish();
      return;
    }
    setDraft([...draft, point]);
    setDraftBulges([...draftBulges, 0]);
    setDrawingError(null);
    onDraftChange(draft.length + 1);
  };
  const pointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const raw = world(event.clientX, event.clientY, false);
    const targets =
      (objectSnaps || tool === 'grade') &&
      (!event.altKey || tool === 'grade') &&
      !spaceDown &&
      !drag &&
      !['select', 'pan'].includes(tool)
        ? findSnapTargets(snapIndex, raw, 12 / view.scale, intersectionSnaps)
        : [];
    setSnapTargets(targets);
    setSnapChoice(0);
    const target = targets[0];
    const point = target
      ? {
          x: target.x,
          y: target.y,
          z: (matchSnapElevation || tool === 'grade') && target.z !== null ? target.z : elevation,
        }
      : world(event.clientX, event.clientY);
    setHover(point);
    onCursorChange(tool === 'grade' && (!target || target.z === null) ? null : point);
    if (drag?.kind === 'pan') {
      setTransientView({
        ...drag.view,
        centerX: drag.view.centerX - (event.clientX - drag.x) / drag.view.scale,
        centerY: drag.view.centerY + (event.clientY - drag.y) / drag.view.scale,
      });
    }
    if (drag?.kind === 'entity' && drag.id) {
      let dx = (event.clientX - drag.x) / drag.view.scale;
      let dy = -(event.clientY - drag.y) / drag.view.scale;
      if (project.settings.snapToGrid) {
        const step = project.settings.gridSize;
        dx = Math.round(dx / step) * step;
        dy = Math.round(dy / step) * step;
      }
      setMovePreview({ ids: drag.ids ?? [drag.id], dx, dy });
    }
    if (drag?.kind === 'box' && drag.start) setBoxPreview({ a: drag.start, b: raw });
    if (drag?.kind === 'vertex' && drag.id && drag.vertex !== undefined) {
      const original = project.entities.find((entity) => entity.id === drag.id)!.points[
        drag.vertex
      ];
      const candidates =
        objectSnaps && !event.altKey
          ? findSnapTargets(snapIndex, raw, 12 / view.scale, intersectionSnaps).filter(
              (target) => target.key !== `${drag.id}:vertex:${drag.vertex}`,
            )
          : [];
      setSnapTargets(candidates);
      const target = candidates[0],
        point = target
          ? { x: target.x, y: target.y, z: original.z }
          : { ...world(event.clientX, event.clientY), z: original.z };
      setVertexPreview({ id: drag.id, index: drag.vertex, point });
      onCursorChange(point);
    }
    if ((drag?.kind === 'feature-label' || drag?.kind === 'annotation') && drag.id && drag.start) {
      const point = {
        ...drag.start,
        x: drag.start.x + (event.clientX - drag.x) / drag.view.scale,
        y: drag.start.y - (event.clientY - drag.y) / drag.view.scale,
      };
      setLabelPreview({
        kind: drag.kind === 'annotation' ? 'annotation' : 'feature',
        id: drag.id,
        point,
      });
      onCursorChange(point);
    }
  };
  const pointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (
      (drag?.kind === 'feature-label' || drag?.kind === 'annotation') &&
      labelPreview &&
      drag.start &&
      (labelPreview.point.x !== drag.start.x || labelPreview.point.y !== drag.start.y)
    ) {
      if (drag.kind === 'feature-label') onMoveLabel(labelPreview.id, labelPreview.point);
      else onMoveAnnotation(labelPreview.id, labelPreview.point);
    }
    if (drag?.kind === 'entity' && movePreview && (movePreview.dx || movePreview.dy))
      onMove(movePreview.ids, movePreview.dx, movePreview.dy);
    if (drag?.kind === 'vertex' && vertexPreview) {
      const original = project.entities.find((entity) => entity.id === vertexPreview.id)!.points[
        vertexPreview.index
      ];
      if (original.x !== vertexPreview.point.x || original.y !== vertexPreview.point.y)
        onMoveVertex(vertexPreview.id, vertexPreview.index, vertexPreview.point);
    }
    if (drag?.kind === 'box' && drag.start) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 3)
        onBoxSelect(drag.start, world(event.clientX, event.clientY, false), Boolean(drag.additive));
      else if (!drag.additive) onSelect(null);
    }
    if (drag?.kind === 'pan' && transientView) {
      onViewChange(transientView);
      setTransientView(null);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    setDrag(null);
    setMovePreview(null);
    setVertexPreview(null);
    setBoxPreview(null);
    setLabelPreview(null);
  };
  const wheel = (event: ReactWheelEvent<SVGSVGElement>) => {
    const before = world(event.clientX, event.clientY, false);
    const scale = Math.max(0.00001, Math.min(1000, view.scale * Math.exp(-event.deltaY * 0.0015)));
    const ratio = view.scale / scale;
    const nextView = {
      scale,
      centerX: before.x - (before.x - view.centerX) * ratio,
      centerY: before.y - (before.y - view.centerY) * ratio,
    };
    setTransientView(nextView);
    if (wheelTimer.current) clearTimeout(wheelTimer.current);
    wheelTimer.current = setTimeout(() => {
      latestViewChange.current(nextView);
      setTransientView(null);
    }, 180);
  };
  const selectEntity = (event: ReactPointerEvent<SVGElement>, entity: DrawingEntity) => {
    if (!editableIds.has(entity.id)) return;
    if (tool !== 'select' || spaceDown || event.button !== 0) return;
    event.stopPropagation();
    if (event.shiftKey) {
      onSelect(entity.id, true);
      return;
    }
    const ids = selectedSet.has(entity.id) ? selectedIds : [entity.id];
    if (!selectedSet.has(entity.id)) onSelect(entity.id);
    const svg = event.currentTarget.ownerSVGElement;
    svg?.setPointerCapture(event.pointerId);
    setDrag({
      kind: 'entity',
      id: entity.id,
      ids,
      x: event.clientX,
      y: event.clientY,
      view: { ...view },
    });
  };
  const beginLabelDrag = (
    event: ReactPointerEvent<SVGElement>,
    kind: 'feature-label' | 'annotation',
    id: string,
    position: Point,
    layer: string,
  ) => {
    if (
      tool !== 'select' ||
      spaceDown ||
      event.button !== 0 ||
      !isLayerEditable(project, layer, isolatedLayers, styles)
    )
      return;
    event.stopPropagation();
    event.preventDefault();
    const svg = event.currentTarget.ownerSVGElement;
    svg?.focus({ preventScroll: true });
    svg?.setPointerCapture(event.pointerId);
    if (kind === 'feature-label') onSelect(id);
    else onSelectAnnotation(id);
    setDrag({ kind, id, start: position, x: event.clientX, y: event.clientY, view: { ...view } });
  };
  const featureLabels = new Map<
    string,
    { x: number; y: number; text: string; position: Point; fontSize: number }
  >();
  const labelCandidates: LabelCandidate[] = [];
  for (const entity of displayEntities) {
    if (entity.label?.visible === false) continue;
    const offset = movePreview && movingSet.has(entity.id) ? movePreview : { dx: 0, dy: 0 };
    const first =
      vertexPreview?.id === entity.id && vertexPreview.index === 0
        ? vertexPreview.point
        : entity.points[0];
    const position =
      labelPreview?.kind === 'feature' && labelPreview.id === entity.id
        ? labelPreview.point
        : entity.label
          ? entityLabelPoint(project, { ...entity, points: [first] })
          : { ...first, x: first.x + 10 / view.scale, y: first.y + 10 / view.scale };
    const moved = { ...position, x: position.x + offset.dx, y: position.y + offset.dy },
      at = screen(moved);
    const text = entity.label
      ? entityLabelText(entity)
      : entity.kind === 'point' || entity.kind === 'contour'
        ? entity.points[0].z.toFixed(2)
        : entity.name;
    const fontSize = entity.label
      ? Math.max(10, Math.min(80, entity.label.textHeight * view.scale))
      : 11;
    featureLabels.set(entity.id, { ...at, text, position: moved, fontSize });
    labelCandidates.push({
      id: `feature:${entity.id}`,
      ...at,
      text,
      fontSize,
      priority: selectedSet.has(entity.id) ? 3 : entity.kind === 'point' ? 1 : 0,
    });
  }
  for (const { annotation, geometry } of annotationRows) {
    const at = screen(
      labelPreview?.kind === 'annotation' && labelPreview.id === annotation.id
        ? labelPreview.point
        : geometry.position,
    );
    labelCandidates.push({
      id: `annotation:${annotation.id}`,
      ...at,
      text: geometry.text,
      fontSize: Math.max(10, Math.min(80, annotation.textHeight * view.scale)),
      priority: selectedAnnotationId === annotation.id ? 3 : 2,
    });
  }
  const visibleLabels = layoutLabels(
    labelCandidates,
    draftingSettings(project).labelDensity,
    size.width,
    size.height,
  );
  let gridStep = project.settings.gridSize;
  while (gridStep * view.scale < 16) gridStep *= 5;
  const gridPx = gridStep * view.scale;
  const origin = screen({ x: 0, y: 0 });
  const patternX = ((origin.x % gridPx) + gridPx) % gridPx;
  const patternY = ((origin.y % gridPx) + gridPx) % gridPx;
  const draftPreview = (() => {
    let points = draft;
    let bulges = draftBulges;
    if ((tool === 'building' || tool === 'boundary-rect') && hover) {
      if (!draft.length) return null;
      const first = draft[0];
      points = [
        first,
        { x: hover.x, y: first.y, z: elevation },
        hover,
        { x: first.x, y: hover.y, z: elevation },
        first,
      ];
      bulges = [];
    } else if (draft.length && hover) {
      const bulge = arcThrough ? bulgeThroughPoint(draft.at(-1)!, arcThrough, hover) : null;
      if (arcThrough && bulge !== null) {
        bulges = [...draftBulges];
        bulges[draft.length - 1] = bulge;
        bulges.push(0);
        points = [...draft, hover];
      } else {
        points = [...draft, ...(arcThrough ? [arcThrough] : []), hover];
        bulges = [...draftBulges, ...(arcThrough ? [0] : []), 0];
      }
    }
    return {
      id: 'draft',
      name: 'Draft',
      layer: '0',
      kind: 'polyline' as const,
      points,
      bulges,
      closed: false,
    };
  })();
  const scaleBarWorld =
    10 ** Math.floor(Math.log10(100 / view.scale)) *
    ([1, 2, 5, 10].find(
      (value) => value * 10 ** Math.floor(Math.log10(100 / view.scale)) * view.scale >= 70,
    ) ?? 10);

  return (
    <div className="drawing-canvas" ref={host} data-testid="drawing-canvas">
      <svg
        width="100%"
        height="100%"
        aria-label="Plan drawing canvas"
        role="application"
        tabIndex={0}
        className={`canvas-svg tool-${tool} ${spaceDown || drag?.kind === 'pan' ? 'is-panning' : ''}`}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={() => {
          setDrag(null);
          setMovePreview(null);
          setVertexPreview(null);
          setBoxPreview(null);
          setLabelPreview(null);
        }}
        onPointerLeave={() => {
          if (!drag) {
            onCursorChange(null);
            setHover(null);
            setSnapTargets([]);
          }
        }}
        onWheel={wheel}
        onDoubleClick={(event) => {
          event.preventDefault();
          finish();
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <defs>
          <pattern
            id="plan-grid"
            x={patternX}
            y={patternY}
            width={gridPx}
            height={gridPx}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${gridPx} 0 L 0 0 0 ${gridPx}`}
              fill="none"
              stroke="#e0e5eb"
              strokeWidth="0.65"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="#ffffff" />
        <rect width="100%" height="100%" fill="url(#plan-grid)" />
        {origin.x >= 0 && origin.x <= size.width && (
          <line
            x1={origin.x}
            x2={origin.x}
            y1="0"
            y2={size.height}
            stroke="#b3bec8"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
        )}
        {origin.y >= 0 && origin.y <= size.height && (
          <line
            y1={origin.y}
            y2={origin.y}
            x1="0"
            x2={size.width}
            stroke="#b3bec8"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
        )}
        {displayEntities.map((entity) => {
          const reference = !designIds.has(entity.id);
          const offset = movePreview && movingSet.has(entity.id) ? movePreview : { dx: 0, dy: 0 };
          const points = entity.points.map((p, index) =>
            vertexPreview?.id === entity.id && vertexPreview.index === index
              ? vertexPreview.point
              : {
                  ...p,
                  x: p.x + offset.dx,
                  y: p.y + offset.dy,
                },
          );
          const selected = selectedSet.has(entity.id);
          const style = layerState(project, entity.layer, styles),
            editable = editableIds.has(entity.id);
          const color = selected
            ? '#175fa6'
            : styles.has(entity.layer.toUpperCase())
              ? colorCss(style.color)
              : reference
                ? '#8a9b99'
                : COLORS[entity.kind];
          const first = screen(points[0]);
          const label = featureLabels.get(entity.id);
          const path = entitySvgPath({ ...entity, points }, screen, view.scale);
          return (
            <g
              key={entity.id}
              data-entity-id={entity.id}
              data-entity-kind={entity.kind}
              data-reference={reference ? 'true' : undefined}
              data-layer={entity.layer}
              data-locked={!editable ? 'true' : undefined}
              opacity={
                (reference ? draftingSettings(project).referenceOpacity : style.locked ? 0.6 : 1) *
                (style.dimmed ? 0.35 : 1)
              }
              pointerEvents={reference || !editable ? 'none' : undefined}
              className={tool === 'select' && editable ? 'selectable-entity' : ''}
            >
              {entity.kind === 'point' ? (
                <g onPointerDown={(event) => selectEntity(event, entity)}>
                  <circle cx={first.x} cy={first.y} r="14" fill="transparent" />
                  <path
                    d={`M ${first.x - 6} ${first.y} h 12 M ${first.x} ${first.y - 6} v 12`}
                    stroke={color}
                    strokeWidth="1.5"
                    pointerEvents="none"
                  />
                  <circle cx={first.x} cy={first.y} r="2" fill={color} pointerEvents="none" />
                </g>
              ) : (
                <>
                  {entity.closed && (
                    <path
                      d={path}
                      fill={entity.kind === 'building' ? '#53777b15' : '#305b4b07'}
                      stroke="none"
                      onPointerDown={(event) => selectEntity(event, entity)}
                    />
                  )}
                  <path
                    data-testid="feature-path"
                    d={path}
                    fill="none"
                    stroke={color}
                    strokeWidth={
                      selected
                        ? 2.4
                        : entity.kind === 'contour' && project.schemaVersion === 4
                          ? isMajorContour(project, entity)
                            ? 2.2
                            : 1
                          : entity.kind === 'boundary'
                            ? 1.9
                            : 1.5
                    }
                    data-contour-class={
                      entity.kind === 'contour' && project.schemaVersion === 4
                        ? isMajorContour(project, entity)
                          ? 'major'
                          : 'minor'
                        : undefined
                    }
                    strokeDasharray={entity.kind === 'boundary' ? '8 4' : undefined}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    pointerEvents="none"
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="14"
                    onPointerDown={(event) => selectEntity(event, entity)}
                  />
                </>
              )}
              {label && visibleLabels.has(`feature:${entity.id}`) && (
                <text
                  data-testid={`feature-label-${entity.id}`}
                  style={{ fontSize: label.fontSize }}
                  x={label.x}
                  y={label.y}
                  className={`canvas-feature-label ${editable && tool === 'select' ? 'movable-label' : ''} ${entity.kind === 'contour' || entity.kind === 'point' ? 'numeric-label' : ''}`}
                  fill={color}
                  onPointerDown={(event) =>
                    beginLabelDrag(event, 'feature-label', entity.id, label.position, entity.layer)
                  }
                >
                  {label.text}
                </text>
              )}
              {selected &&
                editable &&
                selectedIds.length === 1 &&
                tool === 'select' &&
                points.map((point, i) => {
                  const p = screen(point);
                  return (
                    <rect
                      key={i}
                      x={p.x - 3.5}
                      y={p.y - 3.5}
                      width="7"
                      height="7"
                      fill="#ffffff"
                      stroke="#175fa6"
                      strokeWidth="1.5"
                      data-testid={`vertex-grip-${i}`}
                      className="vertex-grip"
                      aria-label={`Move vertex ${i + 1}`}
                      onPointerDown={(event) => {
                        if (event.button !== 0 || spaceDown) return;
                        event.stopPropagation();
                        const svg = event.currentTarget.ownerSVGElement;
                        svg?.focus({ preventScroll: true });
                        svg?.setPointerCapture(event.pointerId);
                        setDrag({
                          kind: 'vertex',
                          id: entity.id,
                          vertex: i,
                          x: event.clientX,
                          y: event.clientY,
                          view: { ...view },
                        });
                      }}
                    />
                  );
                })}
            </g>
          );
        })}
        <AnnotationOverlay
          scale={view.scale}
          project={project}
          rows={annotationRows}
          selectedId={selectedAnnotationId}
          visibleLabels={visibleLabels}
          screen={screen}
          preview={labelPreview?.kind === 'annotation' ? labelPreview : null}
          onSelect={(event, id) => {
            const annotation = project.annotations?.find((item) => item.id === id);
            if (
              tool !== 'select' ||
              spaceDown ||
              !annotation ||
              !isLayerEditable(project, annotation.layer, isolatedLayers)
            )
              return;
            event.stopPropagation();
            onSelectAnnotation(id);
          }}
          onDrag={(event, annotation, position) =>
            beginLabelDrag(event, 'annotation', annotation.id, position, annotation.layer)
          }
        />
        {boxPreview && (
          <rect
            data-testid="selection-window"
            x={Math.min(screen(boxPreview.a).x, screen(boxPreview.b).x)}
            y={Math.min(screen(boxPreview.a).y, screen(boxPreview.b).y)}
            width={Math.abs(screen(boxPreview.a).x - screen(boxPreview.b).x)}
            height={Math.abs(screen(boxPreview.a).y - screen(boxPreview.b).y)}
            className={
              boxPreview.b.x >= boxPreview.a.x ? 'selection-window' : 'selection-window crossing'
            }
            pointerEvents="none"
          />
        )}
        {draftPreview && draftPreview.points.length > 1 && (
          <path
            data-testid="draft-path"
            d={entitySvgPath(draftPreview, screen, view.scale)}
            fill={tool === 'building' || tool === 'boundary-rect' ? '#305b4b0a' : 'none'}
            stroke="#175fa6"
            strokeWidth="1.6"
            strokeDasharray="6 4"
            pointerEvents="none"
          />
        )}
        {draft.map((point, i) => {
          const p = screen(point);
          return (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r="3.5"
              fill="#ffffff"
              stroke="#175fa6"
              strokeWidth="1.5"
              pointerEvents="none"
            />
          );
        })}
        {arcThrough && (
          <g pointerEvents="none" data-testid="arc-through-point">
            <circle cx={screen(arcThrough).x} cy={screen(arcThrough).y} r="5" fill="#175fa6" />
            <text
              x={screen(arcThrough).x + 10}
              y={screen(arcThrough).y - 10}
              className="canvas-feature-label"
            >
              Through point
            </text>
          </g>
        )}
        {hover && !['select', 'pan'].includes(tool) && !drag && (
          <g pointerEvents="none">
            <rect
              x={screen(hover).x - 4}
              y={screen(hover).y - 4}
              width="8"
              height="8"
              fill="none"
              stroke="#175fa6"
              strokeWidth="1"
            />
            <path
              d={`M ${screen(hover).x - 13} ${screen(hover).y} h 8 M ${screen(hover).x + 5} ${screen(hover).y} h 8 M ${screen(hover).x} ${screen(hover).y - 13} v 8 M ${screen(hover).x} ${screen(hover).y + 5} v 8`}
              stroke="#175fa6"
              strokeWidth="0.8"
            />
          </g>
        )}
        {activeSnap && !drag && (
          <g
            pointerEvents="none"
            data-testid="snap-marker"
            stroke="#197b70"
            fill="#fffef4"
            strokeWidth="2"
          >
            {activeSnap.kind === 'midpoint' ? (
              <path d={`M ${screen(activeSnap).x} ${screen(activeSnap).y - 8} l 8 14 h -16 Z`} />
            ) : activeSnap.kind === 'center' || activeSnap.kind === 'point' ? (
              <circle cx={screen(activeSnap).x} cy={screen(activeSnap).y} r="7" />
            ) : activeSnap.kind === 'intersection' ? (
              <path
                d={`M ${screen(activeSnap).x - 7} ${screen(activeSnap).y - 7} l 14 14 m 0 -14 l -14 14`}
              />
            ) : (
              <rect
                x={screen(activeSnap).x - 6}
                y={screen(activeSnap).y - 6}
                width="12"
                height="12"
              />
            )}
          </g>
        )}
        {gradeOverlay && <GradeOverlayGraphic overlay={gradeOverlay} screen={screen} />}
        <g
          transform={`translate(28 ${size.height - 30})`}
          className="canvas-scale"
          pointerEvents="none"
        >
          <path
            d={`M 0 -5 V 0 H ${scaleBarWorld * view.scale} V -5`}
            fill="none"
            stroke="#637368"
            strokeWidth="1.2"
          />
          <text x="0" y="-11">
            {scaleBarWorld} {project.units === 'meters' ? 'm' : 'ft'}
          </text>
        </g>
        <g transform={`translate(${size.width - 38} 44)`} pointerEvents="none">
          <text textAnchor="middle" y="-16" className="north-label">
            N
          </text>
          <path d="M 0 -7 L -5 10 L 0 6 L 5 10 Z" fill="#526a59" />
          <line y1="7" y2="28" stroke="#526a59" strokeWidth="1" />
        </g>
      </svg>
      {activeSnap && (
        <div className="canvas-snap-feedback" data-testid="snap-feedback" role="status">
          <strong>
            {activeSnap.kind === 'center'
              ? 'Arc center'
              : activeSnap.kind[0].toUpperCase() + activeSnap.kind.slice(1)}
          </strong>{' '}
          · {activeSnap.source}
          <span>
            {activeSnap.z === null ? 'Different source elevations' : `Source Z ${activeSnap.z}`} ·{' '}
            {drag?.kind === 'vertex'
              ? 'XY only · grip Z retained'
              : matchSnapElevation || tool === 'grade'
                ? 'Match XYZ'
                : 'XY only'}
          </span>
          {snapTargets.length > 1 && (
            <span>
              Tab cycles {snapChoice + 1}/{snapTargets.length}
            </span>
          )}
        </div>
      )}
      {(drawingError ||
        (segmentMode === 'arc' && ['polyline', 'contour', 'boundary'].includes(tool))) && (
        <div
          className={`canvas-curve-hint ${drawingError ? 'has-error' : ''}`}
          role={drawingError ? 'alert' : 'status'}
        >
          {drawingError ??
            (!draft.length
              ? 'Arc: choose the start point.'
              : arcThrough
                ? 'Choose the arc endpoint. The preview passes through the marked point.'
                : 'Choose a point on the arc, then its endpoint.')}
        </div>
      )}
      {!displayEntities.length && !annotationRows.length && !draft.length && (
        <div className="canvas-empty-hint" aria-hidden="true">
          <span className="eyebrow">MODEL SPACE</span>
          <h2>
            {project.entities.length || (project.references?.length ?? 0)
              ? 'No visible geometry'
              : 'No geometry'}
          </h2>
          <p>
            Choose a drawing tool, then click on the plan.
            <br />
            Your coordinates and elevations stay intact on export.
          </p>
        </div>
      )}
    </div>
  );
});
