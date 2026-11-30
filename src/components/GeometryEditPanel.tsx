import { useState } from 'react';
import { insertMidpoint, removeVertex } from '../core/editing';
import type { DrawingEntity, Project } from '../core/types';

export function SelectionTransform({
  count,
  unit,
  onTransform,
}: {
  count: number;
  unit: string;
  onTransform: (dx: number, dy: number, copy: boolean) => boolean;
}) {
  const [x, setX] = useState('0'),
    [y, setY] = useState('0');
  return (
    <section className="selection-transform" aria-label="Selection editing">
      <div className="inspector-section-heading">
        <span>
          SELECTION · {count} {count === 1 ? 'FEATURE' : 'FEATURES'}
        </span>
      </div>
      <p>
        Shift-click to add or remove. Drag a selected edge to move the group. Drag empty space for a
        window selection.
      </p>
      <form onSubmit={(event) => event.preventDefault()}>
        <div className="displacement-fields">
          <label>
            Δ X · {unit}
            <input
              type="number"
              step="any"
              aria-label="Selection displacement X"
              value={x}
              onChange={(event) => setX(event.target.value)}
            />
          </label>
          <label>
            Δ Y · {unit}
            <input
              type="number"
              step="any"
              aria-label="Selection displacement Y"
              value={y}
              onChange={(event) => setY(event.target.value)}
            />
          </label>
        </div>
        <div className="edit-command-row">
          <button
            disabled={!x.trim() || !y.trim() || (Number(x) === 0 && Number(y) === 0)}
            onClick={() => onTransform(Number(x), Number(y), false)}
          >
            Move selection
          </button>
          <button
            disabled={!x.trim() || !y.trim()}
            onClick={() => onTransform(Number(x), Number(y), true)}
          >
            Copy selection
          </button>
        </div>
      </form>
    </section>
  );
}

export function GeometryEditPanel({
  project,
  entity,
  onEdit,
}: {
  project: Project;
  entity: DrawingEntity;
  onEdit: (entity: DrawingEntity) => boolean;
}) {
  const [vertex, setVertex] = useState(0),
    [error, setError] = useState('');
  const index = Math.min(vertex, entity.points.length - 1);
  const edit = (operation: 'insert' | 'remove') => {
    try {
      const result =
        operation === 'insert'
          ? insertMidpoint(project, entity.id, index)
          : removeVertex(project, entity.id, index);
      if (onEdit(result)) {
        setError('');
        if (operation === 'insert') setVertex(index + 1);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The vertex edit could not be applied.');
    }
  };
  return (
    <details className="vertex-details geometry-edit-panel">
      <summary>Vertex editing</summary>
      <div>
        <p>
          Drag a square grip to change XY while retaining its elevation and circular sweep. Alt
          bypasses object snaps. Z stays unchanged.
        </p>
        <label className="curve-select">
          <span>Vertex</span>
          <select
            aria-label="Vertex to edit"
            value={index}
            onChange={(event) => {
              setVertex(Number(event.target.value));
              setError('');
            }}
          >
            {entity.points.map((_, i) => (
              <option key={i} value={i}>
                Vertex {i + 1}
                {!entity.closed && i === entity.points.length - 1 ? ' · end' : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="edit-command-row">
          <button
            disabled={
              entity.kind === 'point' || (!entity.closed && index === entity.points.length - 1)
            }
            onClick={() => edit('insert')}
          >
            Insert midpoint
          </button>
          <button
            disabled={entity.kind === 'point' || entity.points.length <= (entity.closed ? 3 : 2)}
            onClick={() => edit('remove')}
          >
            Remove vertex
          </button>
        </div>
        {error && (
          <p role="alert" className="curve-edit-error">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
