import { useEffect, useState } from 'react';
import {
  annotationGeometry,
  annotationHeight,
  controlFromSnap,
  createAnnotation,
} from '../core/annotations';
import { isLayerEditable, patchLayer, layerIndex } from '../core/layers';
import type { GradeControl } from '../core/grade';
import type { DrawingEntity, Project, ReviewAnnotation } from '../core/types';

function NumberEdit({
  label,
  value,
  onCommit,
  min,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  min?: number;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <label className="numeric-field">
      <span>{label}</span>
      <input
        type="number"
        step="any"
        aria-label={label}
        value={text}
        min={min}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          const number = Number(text);
          if (
            text.trim() &&
            Number.isFinite(number) &&
            Math.abs(number) <= 1e12 &&
            (min === undefined || number >= min)
          ) {
            if (number !== value) onCommit(number);
          } else setText(String(value));
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}
export function FeatureLabelPanel({
  project,
  entity,
  onChange,
}: {
  project: Project;
  entity: DrawingEntity;
  onChange: (entity: DrawingEntity) => void;
}) {
  const defaults = {
    visible: true,
    offsetX: annotationHeight(project) * 3,
    offsetY: annotationHeight(project) * 3,
    textHeight: annotationHeight(project),
  };
  const patch = (changes: Partial<NonNullable<DrawingEntity['label']>>) =>
    onChange({ ...entity, label: { ...(entity.label ?? defaults), ...changes } });
  return (
    <details className="vertex-details">
      <summary>Label layout</summary>
      <div>
        <label className="annotation-check">
          <input
            type="checkbox"
            aria-label="Show feature label"
            checked={entity.label?.visible !== false}
            onChange={(event) => patch({ visible: event.target.checked })}
          />
          Show label
        </label>
        {entity.label ? (
          <>
            <NumberEdit
              label="Label offset X"
              value={entity.label.offsetX}
              onCommit={(offsetX) => patch({ offsetX })}
            />
            <NumberEdit
              label="Label offset Y"
              value={entity.label.offsetY}
              onCommit={(offsetY) => patch({ offsetY })}
            />
            <NumberEdit
              label="Label text height"
              value={entity.label.textHeight}
              min={0.000001}
              onCommit={(textHeight) => patch({ textHeight })}
            />
            <button
              onClick={() => {
                const next = { ...entity };
                delete next.label;
                onChange(next);
              }}
            >
              Reset automatic label
            </button>
          </>
        ) : (
          <button onClick={() => patch({})}>Place movable label</button>
        )}
        <p>
          Drag the label in Select to save a position. Coordinates and Z stay unchanged. Explicitly
          placed labels are included in DXF; automatic contour/name labels are plan-only.
        </p>
      </div>
    </details>
  );
}
export function AnnotationPanel({
  project,
  controls,
  selectedId,
  onSelect,
  onPick,
  onChange,
}: {
  project: Project;
  controls: GradeControl[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onPick: () => void;
  onChange: (project: Project) => boolean;
}) {
  const [error, setError] = useState('');
  const entities = new Map(
      [...project.entities, ...(project.references ?? []).flatMap((source) => source.entities)].map(
        (entity) => [entity.id, entity],
      ),
    ),
    styles = layerIndex(project);
  const first = controls[0]?.targetKey ? controlFromSnap(project, controls[0].targetKey) : null,
    second = controls[1]?.targetKey ? controlFromSnap(project, controls[1].targetKey) : null;
  const add = (kind: ReviewAnnotation['kind']) => {
    try {
      if (!first || !second)
        throw new Error(
          'Pick vertices, midpoints or arc centers. Intersection controls are temporary checks only.',
        );
      const annotation = createAnnotation(project, kind, first, second);
      if (!isLayerEditable(project, annotation.layer, null, styles))
        throw new Error('Show and unlock the check layer before adding a note.');
      let next: Project = {
        ...project,
        schemaVersion: 4,
        annotations: [...(project.annotations ?? []), annotation],
      };
      next = patchLayer(next, annotation.layer, { purpose: 'checks' });
      if (onChange(next)) {
        setError('');
        onSelect(annotation.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The annotation could not be added.');
    }
  };
  const patch = (id: string, changes: Partial<ReviewAnnotation>) =>
    onChange({
      ...project,
      schemaVersion: 4,
      annotations: (project.annotations ?? []).map((annotation) =>
        annotation.id === id ? { ...annotation, ...changes } : annotation,
      ),
    });
  return (
    <section className="annotation-panel" aria-label="Review annotations">
      <h3>REVIEW ANNOTATIONS</h3>
      <p>
        Pick two source controls, then add a horizontal dimension or signed A→B grade note. Values
        update with their controls.
      </p>
      <button className="workspace-btn" onClick={onPick}>
        Pick annotation controls
      </button>
      {controls.map((control, i) => (
        <p key={i}>
          {i ? 'B' : 'A'} · {control.source}
          <br />
          XYZ {control.point.x}, {control.point.y}, {control.point.z}
        </p>
      ))}
      <div className="edit-command-row">
        <button disabled={!first || !second} onClick={() => add('dimension')}>
          Add dimension
        </button>
        <button disabled={!first || !second} onClick={() => add('grade')}>
          Add grade note
        </button>
      </div>
      {controls.length === 2 && (!first || !second) && (
        <p>
          Use a vertex, midpoint or arc center for persistent controls. Intersections can still be
          measured with Grade check.
        </p>
      )}
      {error && (
        <p role="alert" className="curve-edit-error">
          {error}
        </p>
      )}
      <p>
        Dimensions measure XY run. Arrows indicate fall between supplied elevations, not terrain
        flow. DXF notes are static text and linework.
      </p>
      {(project.annotations ?? []).map((annotation) => {
        let text = '',
          problem = '';
        try {
          text = annotationGeometry(project, annotation, entities).text;
        } catch (err) {
          problem = err instanceof Error ? err.message : 'Invalid controls';
        }
        const selected = annotation.id === selectedId,
          editable = isLayerEditable(project, annotation.layer, null, styles);
        return (
          <div className={`annotation-row ${selected ? 'selected' : ''}`} key={annotation.id}>
            <button
              className="annotation-select"
              onClick={() => onSelect(selected ? null : annotation.id)}
            >
              {annotation.kind === 'grade' ? 'Grade note' : 'Dimension'} ·{' '}
              {text || 'Control needs review'}
            </button>
            {problem && (
              <p role="alert" className="curve-edit-error">
                {problem} Included invalid notes block DXF export.
              </p>
            )}
            {selected && (
              <>
                <p>
                  Layer: {annotation.layer}
                  {!editable ? ' · hidden or locked' : ''}
                </p>
                <fieldset disabled={!editable}>
                  <NumberEdit
                    label="Annotation offset X"
                    value={annotation.offsetX}
                    onCommit={(offsetX) => patch(annotation.id, { offsetX })}
                  />
                  <NumberEdit
                    label="Annotation offset Y"
                    value={annotation.offsetY}
                    onCommit={(offsetY) => patch(annotation.id, { offsetY })}
                  />
                  <NumberEdit
                    label="Annotation text height"
                    value={annotation.textHeight}
                    min={0.000001}
                    onCommit={(textHeight) => patch(annotation.id, { textHeight })}
                  />
                  <label className="annotation-check">
                    <input
                      type="checkbox"
                      aria-label="Include annotation in DXF"
                      checked={annotation.includeInExport}
                      onChange={(event) =>
                        patch(annotation.id, { includeInExport: event.target.checked })
                      }
                    />
                    Include in DXF
                  </label>
                  <button
                    onClick={() => {
                      if (
                        onChange({
                          ...project,
                          annotations: project.annotations!.filter(
                            (item) => item.id !== annotation.id,
                          ),
                        })
                      )
                        onSelect(null);
                    }}
                  >
                    Delete annotation
                  </button>
                </fieldset>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
