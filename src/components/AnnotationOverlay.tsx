import type { PointerEvent } from 'react';
import type { AnnotationGeometry } from '../core/annotations';
import { colorCss, isLayerEditable, layerState, layerIndex } from '../core/layers';
import type { Point, Project, ReviewAnnotation } from '../core/types';

export function AnnotationOverlay({
  project,
  rows,
  selectedId,
  visibleLabels,
  screen,
  preview,
  onSelect,
  onDrag,
  scale,
}: {
  project: Project;
  rows: { annotation: ReviewAnnotation; geometry: AnnotationGeometry }[];
  selectedId: string | null;
  visibleLabels: Set<string>;
  screen: (point: Point) => { x: number; y: number };
  preview: { id: string; point: Point } | null;
  onSelect: (event: PointerEvent<SVGElement>, id: string) => void;
  onDrag: (event: PointerEvent<SVGElement>, annotation: ReviewAnnotation, position: Point) => void;
  scale: number;
}) {
  const styles = layerIndex(project);
  return (
    <g>
      {rows.map(({ annotation, geometry }) => {
        const color =
            annotation.id === selectedId
              ? '#175fa6'
              : colorCss(layerState(project, annotation.layer, styles).color),
          position = preview?.id === annotation.id ? preview.point : geometry.position,
          p = screen(position);
        return (
          <g
            key={annotation.id}
            data-annotation-id={annotation.id}
            data-annotation-kind={annotation.kind}
            opacity={layerState(project, annotation.layer, styles).dimmed ? 0.35 : 1}
          >
            {geometry.lines.map(([a, b], i) => (
              <line
                key={i}
                x1={screen(a).x}
                y1={screen(a).y}
                x2={screen(b).x}
                y2={screen(b).y}
                stroke={color}
                strokeWidth={annotation.id === selectedId ? 1.8 : 1}
                onPointerDown={(event) => onSelect(event, annotation.id)}
              />
            ))}
            {visibleLabels.has(`annotation:${annotation.id}`) && (
              <text
                data-testid={`annotation-label-${annotation.id}`}
                x={p.x}
                y={p.y}
                className={`canvas-feature-label numeric-label ${isLayerEditable(project, annotation.layer, null, styles) ? 'movable-label' : ''}`}
                fill={color}
                style={{ fontSize: Math.max(10, Math.min(80, annotation.textHeight * scale)) }}
                onPointerDown={(event) => onDrag(event, annotation, position)}
              >
                {geometry.text}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
