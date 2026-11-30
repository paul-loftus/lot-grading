import { useState } from 'react';
import {
  colorCss,
  draftingSettings,
  drawingLayers,
  isLayerEditable,
  LAYER_PURPOSES,
  layerKey,
  patchLayer,
  layerIndex,
} from '../core/layers';
import type { LayerPurpose, Project } from '../core/types';

export function LayerPanel({
  project,
  isolated,
  currentLayer,
  onChange,
  onIsolate,
  onCurrentLayer,
}: {
  project: Project;
  isolated: string[] | null;
  currentLayer: string | null;
  onChange: (project: Project) => boolean;
  onIsolate: (names: string[] | null) => void;
  onCurrentLayer: (name: string | null) => void;
}) {
  const [search, setSearch] = useState(''),
    [purpose, setPurpose] = useState<LayerPurpose | ''>(''),
    [newName, setNewName] = useState(''),
    [error, setError] = useState('');
  const rows = drawingLayers(project),
    filtered = rows.filter(
      (layer) =>
        (!purpose || layer.purpose === purpose) &&
        layer.name.toLowerCase().includes(search.toLowerCase()),
    );
  const settings = draftingSettings(project),
    styles = layerIndex(project);
  return (
    <section className="layer-panel" aria-label="Layer management">
      <h3>LAYERS · {rows.length}</h3>
      <p>
        Show controls the plan and snaps. Lock prevents edits. DXF controls delivery independently.
        Imported sources always remain read-only.
      </p>
      <div className="layer-filter-row">
        <input
          aria-label="Search layers"
          placeholder="Find layer"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="Layer purpose filter"
          value={purpose}
          onChange={(event) => setPurpose(event.target.value as LayerPurpose | '')}
        >
          <option value="">All purposes</option>
          {LAYER_PURPOSES.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </div>
      <div className="edit-command-row">
        <button
          disabled={!purpose}
          onClick={() =>
            onIsolate(
              rows
                .filter((layer) => layer.purpose === purpose)
                .map((layer) => layerKey(layer.name)),
            )
          }
        >
          Isolate purpose
        </button>
        <button disabled={!isolated} onClick={() => onIsolate(null)}>
          Restore isolation
        </button>
      </div>
      {isolated && (
        <p role="status">
          Isolation active · {isolated.length} layers. Hidden layers stay hidden. DXF scope is
          unchanged.
        </p>
      )}
      <p className="current-layer">
        Drawing layer: <strong>{currentLayer ?? 'Tool default'}</strong>{' '}
        <button disabled={!currentLayer} onClick={() => onCurrentLayer(null)}>
          Use tool default
        </button>
      </p>
      {filtered.slice(0, 200).map((layer) => (
        <details className="layer-row" key={layerKey(layer.name)} data-layer={layer.name}>
          <summary>
            <span className="layer-swatch" style={{ background: colorCss(layer.color) }} />
            {layer.name}
            <small>
              {layer.proposed} proposed / {layer.reference} reference / {layer.annotations} notes
            </small>
          </summary>
          <div className="layer-flags">
            {(['visible', 'locked', 'dimmed', 'includeInExport'] as const).map((field, i) => (
              <label key={field}>
                <input
                  type="checkbox"
                  aria-label={`${['Show', 'Lock', 'Dim', 'Export'][i]} layer ${layer.name}`}
                  checked={layer[field]}
                  onChange={(event) =>
                    onChange(patchLayer(project, layer.name, { [field]: event.target.checked }))
                  }
                />
                {['Show', 'Lock', 'Dim', 'DXF'][i]}
              </label>
            ))}
          </div>
          <div className="layer-filter-row">
            <label>
              Purpose
              <select
                aria-label={`Purpose of layer ${layer.name}`}
                value={layer.purpose}
                onChange={(event) =>
                  onChange(
                    patchLayer(project, layer.name, {
                      purpose: event.target.value as LayerPurpose,
                    }),
                  )
                }
              >
                {LAYER_PURPOSES.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label>
              CAD color
              <select
                aria-label={`Color of layer ${layer.name}`}
                value={layer.color}
                onChange={(event) =>
                  onChange(patchLayer(project, layer.name, { color: Number(event.target.value) }))
                }
              >
                {[
                  [1, 'Red'],
                  [2, 'Yellow'],
                  [3, 'Green'],
                  [4, 'Cyan'],
                  [5, 'Blue'],
                  [6, 'Magenta'],
                  [7, 'Black / white'],
                  [8, 'Gray'],
                  [9, 'Light gray'],
                ].map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
                {layer.color > 9 && <option value={layer.color}>ACI {layer.color}</option>}
              </select>
            </label>
          </div>
          <div className="edit-command-row">
            <button onClick={() => onIsolate([layerKey(layer.name)])}>Isolate layer</button>
            <button
              disabled={!isLayerEditable(project, layer.name, isolated, styles)}
              onClick={() => onCurrentLayer(layer.name)}
            >
              Use for drawing
            </button>
          </div>
        </details>
      ))}
      {filtered.length > 200 && <p>Showing 200 matching layers. Narrow the search.</p>}
      <form
        className="new-layer"
        onSubmit={(event) => {
          event.preventDefault();
          const name = newName.trim();
          if (!name || rows.some((layer) => layerKey(layer.name) === layerKey(name))) {
            setError('Enter a new, unique layer name.');
            return;
          }
          if (onChange(patchLayer(project, name, { purpose: purpose || 'proposed' }))) {
            setNewName('');
            setError('');
          }
        }}
      >
        <label>
          New layer
          <input
            aria-label="New layer name"
            value={newName}
            maxLength={100}
            onChange={(event) => setNewName(event.target.value)}
          />
        </label>
        <button>Add layer</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <h3>PLAN DISPLAY</h3>
      <label>
        Reference opacity
        <select
          aria-label="Reference opacity"
          value={settings.referenceOpacity}
          onChange={(event) =>
            onChange({
              ...project,
              schemaVersion: 4,
              drafting: { ...settings, referenceOpacity: Number(event.target.value) },
            })
          }
        >
          {[
            [0.1, '10%'],
            [0.25, '25%'],
            [0.5, '50%'],
            [0.7, '70%'],
            [1, '100%'],
          ].map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
          {![0.1, 0.25, 0.5, 0.7, 1].includes(settings.referenceOpacity) && (
            <option value={settings.referenceOpacity}>{settings.referenceOpacity * 100}%</option>
          )}
        </select>
      </label>
      <label>
        Label density
        <select
          aria-label="Plan label density"
          value={settings.labelDensity}
          onChange={(event) =>
            onChange({
              ...project,
              schemaVersion: 4,
              drafting: {
                ...settings,
                labelDensity: event.target.value as typeof settings.labelDensity,
              },
            })
          }
        >
          <option value="all">All labels</option>
          <option value="reduced">Reduce overlaps</option>
          <option value="none">Hide plan labels</option>
        </select>
      </label>
      <label>
        Major contour every
        <select
          aria-label="Major contour interval count"
          value={settings.contourMajorEvery}
          onChange={(event) =>
            onChange({
              ...project,
              schemaVersion: 4,
              drafting: { ...settings, contourMajorEvery: Number(event.target.value) },
            })
          }
        >
          {[2, 5, 10, 20].map((value) => (
            <option key={value} value={value}>
              {value} contour intervals
            </option>
          ))}
          {![2, 5, 10, 20].includes(settings.contourMajorEvery) && (
            <option value={settings.contourMajorEvery}>
              {settings.contourMajorEvery} contour intervals
            </option>
          )}
        </select>
      </label>
      <p>
        Density and dimming affect only the plan. Included CAD layers open on; lock and color carry
        into DXF. Major/minor contour lineweights follow elevations and the contour interval.
      </p>
    </section>
  );
}
