import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Building2,
  Check,
  ChevronDown,
  Copy,
  Crosshair,
  Download,
  Expand,
  FileDown,
  FolderOpen,
  Grid2X2,
  Hand,
  Layers,
  MapPin,
  MousePointer2,
  Pentagon,
  Plus,
  Redo2,
  Ruler,
  Save,
  ScanLine,
  Slash,
  Square,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { DrawingEntity, Point, Project } from '../core/types';
import { UNIT_SYMBOLS } from '../core/types';
import { validateProject } from '../core/project';
import { arcFromBulge, entityLength, entitySignedArea, hasCurves } from '../core/geometry';
import { platform } from '../platform';
import { DrawingCanvas } from './DrawingCanvas';
import { PrecisionEntry } from './PrecisionEntry';
import { ImportReferenceDialog } from './ImportReferenceDialog';
import { ReferencePanel } from './ReferencePanel';
import { FileStatusBar } from './FileStatusBar';
import { GradeCheckPanel, SegmentGradePanel } from './GradePanel';
import { GeometryEditPanel, SelectionTransform } from './GeometryEditPanel';
import { LayerPanel } from './LayerPanel';
import { AnnotationPanel, FeatureLabelPanel } from './AnnotationPanel';
import { editableEntities, isLayerEditable, isLayerVisible, layerKey } from '../core/layers';
import { annotationGeometry, annotationHeight } from '../core/annotations';
import { moveVertex, selectInBox, translateSelection } from '../core/editing';
import type { GradeControl, GradeOverlay } from '../core/grade';
import type { FileState } from '../core/files';
import type { CanvasHandle, DrawingTool, SegmentMode } from './DrawingCanvas';
import '../styles/workspace.css';

export interface WorkspaceProps {
  project: Project;
  onChange: (project: Project) => void;
  onBack: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onExport: () => void;
  onImport?: () => void;
  saveStatus: string;
  fileState: FileState | null;
  onSaveCopy: () => void;
  onCheckFile: () => void;
  onRevealFile: () => void;
  onRelinkFile: () => void;
  onRecovery: () => void;
  fileDialogOpen: boolean;
}
const TOOL_INFO: Record<DrawingTool, { name: string; hint: string; shortcut: string }> = {
  select: {
    name: 'Select',
    hint: 'Shift-click: add/remove. Window →: contained; ←: crossing. Drag grips: XY. Space: pan.',
    shortcut: 'V',
  },
  pan: { name: 'Pan', hint: 'Drag to move around the plan. Scroll to zoom.', shortcut: 'H' },
  polyline: {
    name: 'Polyline',
    hint: 'Choose Line or Arc segments. Enter to finish. Esc to cancel.',
    shortcut: 'L',
  },
  contour: {
    name: 'Contour',
    hint: 'Set the elevation, then trace with Line or Arc. Enter to finish.',
    shortcut: 'C',
  },
  boundary: {
    name: 'Lot boundary',
    hint: 'Trace with Line or Arc. Click the first point or Enter to close.',
    shortcut: 'B',
  },
  'boundary-rect': {
    name: 'Lot rectangle',
    hint: 'Click two opposite corners to draw a rectangular lot boundary.',
    shortcut: '',
  },
  building: {
    name: 'Building',
    hint: 'Click two opposite corners to draw a building footprint.',
    shortcut: 'R',
  },
  point: {
    name: 'Spot elevation',
    hint: 'Set the elevation, then click to place a spot.',
    shortcut: 'P',
  },
  grade: {
    name: 'Grade check',
    hint: 'Pick existing controls A and B to measure their supplied elevations. Escape clears the check.',
    shortcut: 'G',
  },
};
const ICONS = {
  select: MousePointer2,
  pan: Hand,
  polyline: Slash,
  contour: ScanLine,
  boundary: Pentagon,
  'boundary-rect': Square,
  building: Building2,
  point: MapPin,
  grade: Ruler,
};
const KIND_NAMES = {
  polyline: 'Polyline',
  contour: 'Contour',
  boundary: 'Boundary',
  building: 'Building',
  point: 'Spot elevation',
};
const cloneEntities = (entities: DrawingEntity[]) => structuredClone(entities);
type EditState = Pick<
  Project,
  | 'entities'
  | 'references'
  | 'coordinateContext'
  | 'schemaVersion'
  | 'layers'
  | 'drafting'
  | 'annotations'
> & { view?: Project['view'] };
const editState = (project: Project, includeView = false): EditState => ({
  entities: cloneEntities(project.entities),
  references: project.references,
  coordinateContext: project.coordinateContext,
  schemaVersion: project.schemaVersion,
  layers: project.layers,
  drafting: project.drafting,
  annotations: project.annotations,
  ...(includeView ? { view: project.view } : {}),
});

function NumericField({
  value,
  label,
  suffix,
  onCommit,
  min,
  step = 'any',
  testId,
  commitUnchanged = false,
}: {
  value: number;
  label: string;
  suffix?: string;
  onCommit: (value: number) => void;
  min?: number;
  step?: string;
  testId?: string;
  commitUnchanged?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const dirty = useRef(false);
  useEffect(() => {
    setText(String(value));
    dirty.current = false;
  }, [value]);
  const commit = (force = false) => {
    const number = Number(text);
    if (
      text.trim() &&
      Number.isFinite(number) &&
      Math.abs(number) <= 1e12 &&
      (min === undefined || number >= min)
    ) {
      if (number !== value || (commitUnchanged && (dirty.current || force))) onCommit(number);
      setText(String(value));
    } else setText(String(value));
    dirty.current = false;
  };
  return (
    <label className="numeric-field">
      <span>{label}</span>
      <div>
        <input
          type="number"
          aria-label={label}
          data-testid={testId}
          value={text}
          min={min}
          step={step}
          onChange={(event) => {
            dirty.current = true;
            setText(event.target.value);
          }}
          onBlur={() => commit()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              if (commitUnchanged && Number(text) === value) commit(true);
              event.currentTarget.blur();
            }
          }}
        />
        {suffix && <span className="input-suffix">{suffix}</span>}
      </div>
    </label>
  );
}

function TextField({
  value,
  label,
  onCommit,
  maxLength = 200,
  validate,
}: {
  value: string;
  label: string;
  onCommit: (value: string) => void;
  maxLength?: number;
  validate?: (value: string) => string | null;
}) {
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setText(value);
    setError(null);
  }, [value]);
  return (
    <label className="text-field">
      <span>{label}</span>
      <input
        value={text}
        maxLength={maxLength}
        aria-label={label}
        aria-invalid={!!error}
        onChange={(event) => {
          setText(event.target.value);
          setError(null);
        }}
        onBlur={() => {
          const next = text.trim();
          const message = !next ? 'Enter a value.' : validate?.(next);
          if (message) {
            setError(message);
            setText(value);
            return;
          }
          if (next !== value) onCommit(next);
          else setText(value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

export function Workspace({
  project,
  onChange,
  onBack,
  onSave,
  onSaveAs,
  onExport,
  onImport,
  saveStatus,
  fileState,
  onSaveCopy,
  onCheckFile,
  onRevealFile,
  onRelinkFile,
  onRecovery,
  fileDialogOpen,
}: WorkspaceProps) {
  const [tool, setTool] = useState<DrawingTool>('select');
  const [segmentMode, setSegmentMode] = useState<SegmentMode>('line');
  const [elevation, setElevation] = useState(100);
  const [selection, setSelection] = useState<string[]>([]);
  const [isolatedLayers, setIsolatedLayers] = useState<string[] | null>(null);
  const [currentLayer, setCurrentLayer] = useState<string | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const proposedIds = useMemo(
    () => new Set(editableEntities(project, isolatedLayers).map((entity) => entity.id)),
    [project.entities, project.layers, isolatedLayers],
  );
  const selectedIds = useMemo(
    () => selection.filter((id) => proposedIds.has(id)),
    [selection, proposedIds],
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectionKey = useMemo(() => selectedIds.join(','), [selectedIds]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const setSelectedId = (id: string | null) => setSelection(id ? [id] : []);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [placementAnchor, setPlacementAnchor] = useState<Point | null>(null);
  const [objectSnaps, setObjectSnaps] = useState(true);
  const [matchSnapElevation, setMatchSnapElevation] = useState(false);
  const [intersectionSnaps, setIntersectionSnaps] = useState(true);
  const [draftCount, setDraftCount] = useState(0);
  const [pendingArc, setPendingArc] = useState(false);
  const [gradeControls, setGradeControls] = useState<GradeControl[]>([]);
  const [segmentOverlay, setSegmentOverlay] = useState<GradeOverlay | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [tab, setTab] = useState<'properties' | 'features' | 'layers' | 'annotations'>(
    'properties',
  );
  const [menu, setMenu] = useState(false);
  const [referenceImport, setReferenceImport] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const history = useRef<{ past: EditState[]; future: EditState[] }>({
    past: [],
    future: [],
  });
  const canvas = useRef<CanvasHandle>(null);
  useEffect(() => {
    canvas.current?.cancelGesture();
    setSelection((previous) => previous.filter((id) => proposedIds.has(id)));
    setGradeControls([]);
    setSegmentOverlay(null);
    if (selectedAnnotationId) {
      const annotation = project.annotations?.find((item) => item.id === selectedAnnotationId);
      if (!annotation || !isLayerEditable(project, annotation.layer, isolatedLayers))
        setSelectedAnnotationId(null);
    }
  }, [project.layers, isolatedLayers]);
  const selected = selectedId
    ? (project.entities.find((entity) => entity.id === selectedId) ?? null)
    : null;
  const unit = UNIT_SYMBOLS[project.units];
  const precision = (value: number) =>
    value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  useEffect(() => {
    history.current = { past: [], future: [] };
    setSelectedId(null);
    setHistoryVersion((value) => value + 1);
  }, [project.id]);
  useEffect(() => setEditError(null), [selectedId, project.id]);
  useEffect(() => {
    setGradeControls([]);
    setSegmentOverlay(null);
  }, [tool, project.id]);
  const commitProject = (candidate: Project) => {
    let next: Project;
    try {
      next = validateProject({
        ...candidate,
        updatedAt: new Date().toISOString(),
      });
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'This geometry could not be saved.');
      return false;
    }
    history.current.past.push(editState(project, candidate.view !== project.view));
    if (history.current.past.length > 100) history.current.past.shift();
    history.current.future = [];
    setHistoryVersion((value) => value + 1);
    setEditError(null);
    onChange(next);
    setGradeControls([]);
    setSegmentOverlay(null);
    return true;
  };
  const commit = (entities: DrawingEntity[]) =>
    commitProject({
      ...project,
      schemaVersion:
        project.schemaVersion === 4 ||
        entities.some((entity) => entity.label !== undefined || entity.topologyId !== undefined)
          ? 4
          : project.schemaVersion === 3
            ? 3
            : project.schemaVersion === 2 || entities.some(hasCurves)
              ? 2
              : 1,
      entities,
    });
  const updateSelected = (changes: Partial<DrawingEntity>) => {
    if (selected)
      commit(
        project.entities.map((entity) =>
          entity.id === selected.id ? { ...entity, ...changes } : entity,
        ),
      );
  };
  const updateBulge = (index: number, value: number) => {
    if (!selected) return;
    const bulges = selected.bulges ? [...selected.bulges] : selected.points.map(() => 0);
    bulges[index] = value;
    updateSelected({ bulges });
  };
  const deleteSelected = () => {
    if (selectedAnnotationId) {
      const annotation = project.annotations?.find((item) => item.id === selectedAnnotationId);
      if (annotation && isLayerEditable(project, annotation.layer, isolatedLayers)) {
        commitProject({
          ...project,
          annotations: project.annotations!.filter((item) => item.id !== annotation.id),
        });
        setSelectedAnnotationId(null);
      }
      return;
    }
    if (selectedIds.length) {
      commit(project.entities.filter((entity) => !selectedSet.has(entity.id)));
      setSelectedId(null);
    }
  };
  const transformSelection = (dx: number, dy: number, copy = false, ids = selectedIds) => {
    try {
      const result = translateSelection(project, ids, dx, dy, copy);
      if (!commit(result.entities)) return false;
      setSelection(result.selection);
      return true;
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'The selection could not be edited.');
      return false;
    }
  };
  const duplicateSelected = () => {
    if (!selectedIds.length) return;
    const step = project.settings.gridSize * 2;
    transformSelection(step, -step, true);
  };
  const undo = () => {
    setGradeControls([]);
    setSegmentOverlay(null);
    canvas.current?.cancel();
    const state = history.current.past.pop();
    if (!state) return;
    history.current.future.push(editState(project, Boolean(state.view)));
    setHistoryVersion((value) => value + 1);
    onChange({ ...project, ...state, updatedAt: new Date().toISOString() });
  };
  const redo = () => {
    setGradeControls([]);
    setSegmentOverlay(null);
    canvas.current?.cancel();
    const state = history.current.future.pop();
    if (!state) return;
    history.current.past.push(editState(project, Boolean(state.view)));
    setHistoryVersion((value) => value + 1);
    onChange({ ...project, ...state, updatedAt: new Date().toISOString() });
  };
  useEffect(() =>
    platform.onMenuAction((action) => {
      if (referenceImport || fileDialogOpen) return;
      if (action !== 'undo' && action !== 'redo') return;
      if (document.activeElement?.matches('input, textarea, [contenteditable]')) {
        document.execCommand(action);
      } else if (action === 'undo') undo();
      else redo();
    }),
  );
  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (referenceImport || fileDialogOpen) return;
      const input = (event.target as HTMLElement).closest(
        'input, textarea, select, [contenteditable]',
      );
      if (event.metaKey || event.ctrlKey) {
        if (!input && event.key.toLowerCase() === 'a') {
          event.preventDefault();
          setSelection([...proposedIds]);
          setSelectedAnnotationId(null);
          setTool('select');
          setTab('properties');
          return;
        }
        if (!input && event.key.toLowerCase() === 'z') {
          event.preventDefault();
          if (event.shiftKey) redo();
          else undo();
          return;
        }
        if (!input && event.key.toLowerCase() === 'y') {
          event.preventDefault();
          redo();
          return;
        }
        return;
      }
      if (input) return;
      if (['polyline', 'contour', 'boundary'].includes(tool)) {
        if (event.key.toLowerCase() === 'a') {
          event.preventDefault();
          setSegmentMode('arc');
        }
        if (event.key.toLowerCase() === 's') {
          event.preventDefault();
          setSegmentMode('line');
        }
      }
      const shortcuts: Record<string, DrawingTool> = {
        v: 'select',
        h: 'pan',
        l: 'polyline',
        c: 'contour',
        b: 'boundary',
        r: 'building',
        p: 'point',
        g: 'grade',
      };
      const next = shortcuts[event.key.toLowerCase()];
      if (next) {
        event.preventDefault();
        setTool(next);
        setSelectedAnnotationId(null);
        if (next !== 'select') setSelectedId(null);
        setTab('properties');
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteSelected();
      }
      if (event.key === 'Escape') {
        canvas.current?.cancel();
        setSelectedId(null);
        setSelectedAnnotationId(null);
        setGradeControls([]);
        setSegmentOverlay(null);
      }
    };
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  });
  const patchSettings = (settings: Partial<Project['settings']>) =>
    onChange({
      ...project,
      settings: { ...project.settings, ...settings },
      updatedAt: new Date().toISOString(),
    });
  const selectTool = (next: DrawingTool) => {
    setTool(next);
    if (next !== 'select') setSelectedId(null);
    setTab('properties');
    setSelectedAnnotationId(null);
  };
  const selectFeature = (id: string | null, additive = false) => {
    if (id && !proposedIds.has(id)) return;
    setSelectedAnnotationId(null);
    if (id && additive)
      setSelection((previous) =>
        previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id],
      );
    else setSelectedId(id);
    if (id) setTab('properties');
  };
  const perimeter = selected ? entityLength(selected) : 0;
  const area = selected?.closed ? Math.abs(entitySignedArea(selected)) : 0;
  const selectAnnotation = (id: string | null) => {
    setSelectedAnnotationId(id);
    setSelectedId(null);
    setTool('select');
    setTab('annotations');
  };
  void historyVersion;

  return (
    <main className="workspace" data-testid="workspace">
      <header className="workspace-header">
        <button className="workspace-back" onClick={onBack} aria-label="Back to projects">
          <ArrowLeft size={17} />
          <span>Projects</span>
        </button>
        <span className="header-divider" />
        <div className="workspace-project-title">
          <span className="workspace-version">
            LOTGRADE <span>v0</span>
          </span>
          <h1>{project.name}</h1>
        </div>
        <div className="workspace-header-actions">
          <span className="save-status">
            <span className="status-dot" />
            {saveStatus}
          </span>
          <div className="save-button-group">
            <button className="workspace-btn" onClick={onSave}>
              <Save size={15} />
              Save project
            </button>
            <button
              className="workspace-btn save-more"
              aria-label="More save options"
              onClick={() => setMenu(!menu)}
            >
              <ChevronDown size={13} />
            </button>
            {menu && (
              <div className="workspace-dropdown">
                <button
                  onClick={() => {
                    onSaveAs();
                    setMenu(false);
                  }}
                >
                  <FileDown size={15} />
                  Save project as…
                </button>
                <button
                  onClick={() => {
                    onSaveCopy();
                    setMenu(false);
                  }}
                >
                  <Copy size={15} />
                  Save a copy…
                </button>
                {onImport && (
                  <button
                    onClick={() => {
                      onImport();
                      setMenu(false);
                    }}
                  >
                    <FolderOpen size={15} />
                    Open project file…
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            className="workspace-btn"
            onClick={() => {
              canvas.current?.cancel();
              setSelectedId(null);
              setTool('select');
              setReferenceImport(true);
            }}
          >
            Import reference
          </button>
          <button
            className="workspace-btn workspace-btn-primary"
            onClick={onExport}
            data-testid="export-dxf"
          >
            <Download size={15} />
            Export DXF
            <ArrowUpRight size={13} />
          </button>
        </div>
      </header>
      <FileStatusBar
        state={fileState}
        onCheck={onCheckFile}
        onReveal={onRevealFile}
        onRelink={onRelinkFile}
        onRecovery={() => {
          canvas.current?.cancel();
          onRecovery();
        }}
      />
      <div className="workspace-toolbar">
        <div className="toolbar-section">
          <span className="toolbar-label">PLAN WORKSPACE</span>
          <span className="view-badge">2D</span>
        </div>
        <div className="toolbar-section toolbar-history">
          <button
            aria-label="Undo"
            title="Undo (⌘/Ctrl Z)"
            disabled={!history.current.past.length}
            onClick={undo}
          >
            <Undo2 size={17} />
          </button>
          <button
            aria-label="Redo"
            title="Redo (⌘/Ctrl Shift Z)"
            disabled={!history.current.future.length}
            onClick={redo}
          >
            <Redo2 size={17} />
          </button>
          <span className="toolbar-divider" />
          <button
            title="Fit drawing to view"
            aria-label="Fit drawing"
            onClick={() => canvas.current?.fit()}
          >
            <Expand size={16} />
          </button>
        </div>
        <div className="toolbar-section toolbar-settings">
          <button
            className={`snap-toggle ${objectSnaps || tool === 'grade' ? 'active' : ''}`}
            aria-pressed={objectSnaps || tool === 'grade'}
            disabled={tool === 'grade'}
            aria-label="Object snaps"
            onClick={() => setObjectSnaps(!objectSnaps)}
            title={
              tool === 'grade'
                ? 'Grade check uses source XYZ targets'
                : 'Snap to geometry; hold Alt/Option to temporarily bypass object snaps'
            }
          >
            <Crosshair size={14} />
            Object snap<span>{objectSnaps || tool === 'grade' ? 'ON' : 'OFF'}</span>
          </button>
          <button
            className={`snap-toggle ${project.settings.snapToGrid ? 'active' : ''}`}
            aria-pressed={project.settings.snapToGrid}
            onClick={() => patchSettings({ snapToGrid: !project.settings.snapToGrid })}
          >
            <Grid2X2 size={14} />
            Grid snap<span>{project.settings.snapToGrid ? 'ON' : 'OFF'}</span>
          </button>
          <span className="toolbar-divider" />
          <span className="project-units">
            {project.units === 'meters'
              ? 'METERS'
              : project.units === 'us-survey-feet'
                ? 'US SURVEY FEET'
                : 'FEET'}
          </span>
        </div>
      </div>
      <div className="workspace-body">
        <nav className="drawing-tools" aria-label="Drawing tools">
          {(
            [
              'select',
              'pan',
              'polyline',
              'contour',
              'boundary',
              'building',
              'point',
              'grade',
            ] as DrawingTool[]
          ).map((item, i) => {
            const Icon = ICONS[item];
            const active = tool === item || (item === 'boundary' && tool === 'boundary-rect');
            return (
              <div key={item}>
                {i === 2 && <div className="tool-separator" />}
                <button
                  className={`drawing-tool ${active ? 'active' : ''}`}
                  aria-label={TOOL_INFO[item].name}
                  aria-pressed={active}
                  title={`${TOOL_INFO[item].name} (${TOOL_INFO[item].shortcut})`}
                  onClick={() => selectTool(item)}
                  data-testid={`tool-${item}`}
                >
                  <Icon size={20} strokeWidth={1.6} />
                  <span>
                    {item === 'boundary'
                      ? 'Boundary'
                      : item === 'point'
                        ? 'Spot'
                        : TOOL_INFO[item].name}
                  </span>
                </button>
              </div>
            );
          })}
          <div className="tools-bottom">
            <span className="tool-version">V.0</span>
          </div>
        </nav>
        <section className="canvas-region" aria-label="Drawing workspace">
          <div className="canvas-context">
            <span className="canvas-context-dot" />
            <span>{TOOL_INFO[tool].name}</span>
            {!['select', 'pan', 'grade'].includes(tool) && (
              <>
                <span className="context-divider" />
                <span className="context-elevation">
                  EL. {precision(elevation)} {unit}
                </span>
              </>
            )}
          </div>
          <DrawingCanvas
            ref={canvas}
            project={project}
            isolatedLayers={isolatedLayers}
            drawingLayer={currentLayer}
            selectedAnnotationId={selectedAnnotationId}
            onSelectAnnotation={selectAnnotation}
            onMoveLabel={(id, position) => {
              const entity = project.entities.find((item) => item.id === id);
              if (!entity || !isLayerEditable(project, entity.layer, isolatedLayers)) return;
              const label = {
                visible: true,
                textHeight: entity.label?.textHeight ?? annotationHeight(project),
                offsetX: position.x - entity.points[0].x,
                offsetY: position.y - entity.points[0].y,
              };
              commit(project.entities.map((item) => (item.id === id ? { ...item, label } : item)));
            }}
            onMoveAnnotation={(id, position) => {
              const annotation = project.annotations?.find((item) => item.id === id);
              if (!annotation || !isLayerEditable(project, annotation.layer, isolatedLayers))
                return;
              try {
                const previous = annotationGeometry(project, annotation).position;
                commitProject({
                  ...project,
                  annotations: project.annotations!.map((item) =>
                    item.id === id
                      ? {
                          ...item,
                          offsetX: item.offsetX + position.x - previous.x,
                          offsetY: item.offsetY + position.y - previous.y,
                        }
                      : item,
                  ),
                });
              } catch (error) {
                setEditError(
                  error instanceof Error ? error.message : 'The annotation could not be moved.',
                );
              }
            }}
            tool={tool}
            segmentMode={segmentMode}
            elevation={elevation}
            objectSnaps={objectSnaps}
            matchSnapElevation={matchSnapElevation}
            intersectionSnaps={intersectionSnaps}
            onGradePick={(control) => {
              setGradeControls((previous) =>
                previous.length >= 2 ? [control] : [...previous, control],
              );
              if (tab !== 'annotations') setTab('properties');
            }}
            gradeOverlay={
              tool === 'grade'
                ? gradeControls.length
                  ? { a: gradeControls[0].point, b: gradeControls[1]?.point }
                  : null
                : segmentOverlay
            }
            onElevationChange={setElevation}
            onAnchorChange={setPlacementAnchor}
            selectedIds={selectedIds}
            onSelect={selectFeature}
            onBoxSelect={(a, b, additive) => {
              const ids = selectInBox(project, a, b, isolatedLayers);
              setSelection(additive ? [...new Set([...selectedIds, ...ids])] : ids);
              setTab('properties');
            }}
            onCreate={(entity) => {
              if (!isLayerEditable(project, entity.layer, isolatedLayers)) {
                setEditError(
                  'The drawing layer is hidden, locked or outside the current isolation. Choose a writable layer in Layers.',
                );
                return false;
              }
              return commit([...project.entities, entity]);
            }}
            onMove={(ids, dx, dy) => {
              transformSelection(dx, dy, false, ids);
            }}
            onMoveVertex={(id, index, point) => {
              try {
                const entity = moveVertex(project, id, index, point);
                commit(project.entities.map((item) => (item.id === id ? entity : item)));
              } catch (error) {
                setEditError(
                  error instanceof Error ? error.message : 'The grip edit could not be applied.',
                );
              }
            }}
            onViewChange={(view) => onChange({ ...project, view })}
            onCursorChange={setCursor}
            onDraftChange={(count, pending = false) => {
              setDraftCount(count);
              setPendingArc(pending);
            }}
          />
          {editError && (
            <div className="workspace-edit-error" role="alert">
              {editError}
            </div>
          )}
          {isolatedLayers && (
            <button className="isolation-indicator" onClick={() => setIsolatedLayers(null)}>
              ISOLATION · restore all visible layers
            </button>
          )}
          {draftCount > 0 && (
            <div className="draft-actions">
              <span>
                {draftCount} {draftCount === 1 ? 'point' : 'points'} placed
                {pendingArc && ' · choose arc end'}
              </span>
              {['polyline', 'contour', 'boundary'].includes(tool) && (
                <button
                  onClick={() => canvas.current?.finish()}
                  disabled={pendingArc || draftCount < (tool === 'boundary' ? 3 : 2)}
                >
                  <Check size={14} />
                  Finish{tool === 'boundary' ? ' boundary' : ' line'}
                </button>
              )}
              <button
                className="draft-cancel"
                onClick={() => canvas.current?.cancel()}
                aria-label="Cancel drawing"
              >
                <X size={15} />
              </button>
            </div>
          )}
          <div className="canvas-zoom-controls">
            <button
              aria-label="Zoom in"
              onClick={() =>
                onChange({
                  ...project,
                  view: { ...project.view, scale: Math.min(1000, project.view.scale * 1.25) },
                })
              }
            >
              <ZoomIn size={17} />
            </button>
            <button
              aria-label="Zoom out"
              onClick={() =>
                onChange({
                  ...project,
                  view: { ...project.view, scale: Math.max(0.00001, project.view.scale / 1.25) },
                })
              }
            >
              <ZoomOut size={17} />
            </button>
            <span />
            <button aria-label="Fit drawing to view" onClick={() => canvas.current?.fit()}>
              <Expand size={16} />
            </button>
          </div>
        </section>
        <aside className="drawing-inspector" aria-label="Drawing properties">
          <div className="inspector-tabs">
            <button
              className={tab === 'properties' ? 'active' : ''}
              onClick={() => setTab('properties')}
            >
              Properties
            </button>
            <button
              className={tab === 'features' ? 'active' : ''}
              onClick={() => setTab('features')}
            >
              Features<span>{project.entities.length}</span>
            </button>
            <button className={tab === 'layers' ? 'active' : ''} onClick={() => setTab('layers')}>
              Layers
            </button>
            <button
              className={tab === 'annotations' ? 'active' : ''}
              onClick={() => setTab('annotations')}
            >
              Notes
            </button>
          </div>
          {tab === 'layers' ? (
            <div className="inspector-content">
              <LayerPanel
                project={project}
                isolated={isolatedLayers}
                currentLayer={currentLayer}
                onChange={commitProject}
                onIsolate={setIsolatedLayers}
                onCurrentLayer={setCurrentLayer}
              />
            </div>
          ) : tab === 'annotations' ? (
            <div className="inspector-content">
              <AnnotationPanel
                project={project}
                controls={gradeControls}
                selectedId={selectedAnnotationId}
                onSelect={selectAnnotation}
                onPick={() => {
                  selectTool('grade');
                  setSelectedId(null);
                  setTab('annotations');
                }}
                onChange={commitProject}
              />
            </div>
          ) : tab === 'features' ? (
            <div className="feature-list">
              <ReferencePanel
                project={project}
                onChange={(references) => commitProject({ ...project, references })}
              />
              <div className="inspector-section-heading">
                <Layers size={14} />
                <span>DRAWING FEATURES</span>
              </div>
              {project.entities.length ? (
                project.entities.map((entity) => {
                  const Icon = ICONS[entity.kind === 'point' ? 'point' : entity.kind];
                  return (
                    <button
                      key={entity.id}
                      className={`feature-row ${selectedSet.has(entity.id) ? 'active' : ''}`}
                      aria-pressed={selectedSet.has(entity.id)}
                      disabled={!proposedIds.has(entity.id)}
                      title={
                        !proposedIds.has(entity.id)
                          ? 'Layer is hidden, locked or outside isolation'
                          : entity.layer
                      }
                      onClick={(event) => {
                        selectFeature(entity.id, event.shiftKey);
                        setTool('select');
                        setTab(event.shiftKey ? 'features' : 'properties');
                      }}
                    >
                      <Icon size={16} />
                      <span>
                        <strong>{entity.name}</strong>
                        <small>
                          {KIND_NAMES[entity.kind]} · {entity.points.length}{' '}
                          {entity.points.length === 1 ? 'vertex' : 'vertices'}
                        </small>
                      </span>
                      <span className="feature-elevation">{precision(entity.points[0].z)}</span>
                    </button>
                  );
                })
              ) : (
                <div className="inspector-empty">
                  <Layers size={26} strokeWidth={1} />
                  <p>
                    Your drawing features
                    <br />
                    will appear here.
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="inspector-content">
              {selectedIds.length > 0 && (
                <SelectionTransform
                  key={selectionKey}
                  count={selectedIds.length}
                  unit={unit}
                  onTransform={transformSelection}
                />
              )}
              {selectedIds.length > 1 ? (
                <>
                  <div className="inspector-selection-heading">
                    <span>{selectedIds.length} FEATURES SELECTED</span>
                    <button aria-label="Clear selection" onClick={() => setSelectedId(null)}>
                      <X size={14} />
                    </button>
                  </div>
                  <p className="selection-members">
                    {project.entities
                      .filter((entity) => selectedSet.has(entity.id))
                      .slice(0, 8)
                      .map((entity) => entity.name)
                      .join(' · ')}
                    {selectedIds.length > 8 && ` · +${selectedIds.length - 8} more`}
                  </p>
                  <div className="edit-command-row">
                    <button onClick={duplicateSelected}>Duplicate selection</button>
                    <button onClick={deleteSelected}>Delete selection</button>
                  </div>
                </>
              ) : selected ? (
                <>
                  <div className="inspector-selection-heading">
                    <span className={`feature-kind-dot kind-${selected.kind}`} />
                    <span>{KIND_NAMES[selected.kind].toUpperCase()}</span>
                    <button aria-label="Clear selection" onClick={() => setSelectedId(null)}>
                      <X size={14} />
                    </button>
                  </div>
                  <TextField
                    label="Feature name"
                    value={selected.name}
                    onCommit={(name) => updateSelected({ name })}
                  />
                  <NumericField
                    label={
                      selected.points.every((p) => p.z === selected.points[0].z)
                        ? 'Elevation'
                        : 'Set all elevations'
                    }
                    value={selected.points[0].z}
                    commitUnchanged={selected.points.some(
                      (point) => point.z !== selected.points[0].z,
                    )}
                    suffix={unit}
                    onCommit={(z) =>
                      updateSelected({ points: selected.points.map((point) => ({ ...point, z })) })
                    }
                  />
                  <TextField
                    label="DXF layer"
                    value={selected.layer}
                    maxLength={100}
                    validate={(layer) =>
                      /[<>/\\":;?*|=,\u0000-\u001f\u007f]/.test(layer)
                        ? 'Use a layer name without punctuation such as commas or colons.'
                        : null
                    }
                    onCommit={(layer) => updateSelected({ layer })}
                  />
                  <div className="feature-measurements">
                    <div>
                      <span>Vertices</span>
                      <strong>{selected.points.length}</strong>
                    </div>
                    {selected.kind !== 'point' && (
                      <div>
                        <span>{selected.closed ? 'Perimeter' : 'Length'}</span>
                        <strong>
                          {precision(perimeter)} <small>{unit}</small>
                        </strong>
                      </div>
                    )}
                    {selected.closed && (
                      <div>
                        <span>Area</span>
                        <strong>
                          {precision(area)} <small>{unit}²</small>
                        </strong>
                      </div>
                    )}
                  </div>
                  <GeometryEditPanel
                    key={`geometry-${selected.id}`}
                    project={project}
                    entity={selected}
                    onEdit={(entity) =>
                      commit(
                        project.entities.map((item) => (item.id === entity.id ? entity : item)),
                      )
                    }
                  />
                  <FeatureLabelPanel
                    project={project}
                    entity={selected}
                    onChange={(entity) =>
                      commit(
                        project.entities.map((item) => (item.id === entity.id ? entity : item)),
                      )
                    }
                  />
                  {selected.kind !== 'point' && (
                    <SegmentGradePanel
                      key={selected.id}
                      project={project}
                      entity={selected}
                      unit={unit}
                      onOverlay={setSegmentOverlay}
                      onApply={(entity) =>
                        commit(
                          project.entities.map((item) => (item.id === entity.id ? entity : item)),
                        )
                      }
                    />
                  )}
                  <details className="vertex-details">
                    <summary>
                      Vertex coordinates
                      <ChevronDown size={13} />
                    </summary>
                    <div>
                      {selected.points.map((point, index) => (
                        <div className="vertex-editor" key={`${selected.id}-${index}`}>
                          <span className="vertex-number">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div>
                            {(['x', 'y', 'z'] as const).map((axis) => (
                              <NumericField
                                key={axis}
                                label={`${axis.toUpperCase()} · vertex ${index + 1}`}
                                value={point[axis]}
                                onCommit={(value) =>
                                  updateSelected({
                                    points: selected.points.map((p, i) =>
                                      ((selected.kind === 'contour' || hasCurves(selected)) &&
                                        axis === 'z') ||
                                      i === index
                                        ? { ...p, [axis]: value }
                                        : p,
                                    ),
                                  })
                                }
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                  {['polyline', 'contour', 'boundary'].includes(selected.kind) && (
                    <details className="vertex-details curve-segments">
                      <summary>
                        Segments and curves
                        <ChevronDown size={13} />
                      </summary>
                      <div>
                        <p className="curve-note">
                          Circular arcs use one elevation. Editing a curved path's vertex Z moves
                          the whole path. Straight paths can keep different elevations.
                        </p>
                        {selected.points
                          .slice(0, selected.closed ? undefined : -1)
                          .map((start, index) => {
                            const end = selected.points[(index + 1) % selected.points.length];
                            const bulge = selected.bulges?.[index] ?? 0;
                            const arc = arcFromBulge(start, end, bulge);
                            const chord = Math.hypot(end.x - start.x, end.y - start.y);
                            const planar = selected.points.every((point) => point.z === start.z);
                            return (
                              <div className="curve-segment" key={`${selected.id}-${index}`}>
                                <label className="curve-select">
                                  <span>
                                    Segment {index + 1}: vertex {index + 1} →{' '}
                                    {((index + 1) % selected.points.length) + 1}
                                  </span>
                                  <select
                                    aria-label={`Segment ${index + 1} type`}
                                    value={bulge ? 'arc' : 'line'}
                                    onChange={(event) =>
                                      updateBulge(
                                        index,
                                        event.target.value === 'arc' ? Math.tan(Math.PI / 8) : 0,
                                      )
                                    }
                                  >
                                    <option value="line">Straight</option>
                                    <option value="arc" disabled={!planar || chord < 1e-9}>
                                      Arc
                                    </option>
                                  </select>
                                </label>
                                {!planar && (
                                  <p className="curve-note">
                                    Set all elevations to one Z to enable an arc.
                                  </p>
                                )}
                                {arc && (
                                  <>
                                    <NumericField
                                      label={`Radius · segment ${index + 1}`}
                                      value={arc.radius}
                                      suffix={unit}
                                      min={chord / 2}
                                      onCommit={(radius) => {
                                        const minorSweep =
                                          2 * Math.asin(Math.min(1, chord / (2 * radius)));
                                        const sweep =
                                          Math.abs(bulge) > 1
                                            ? 2 * Math.PI - minorSweep
                                            : minorSweep;
                                        updateBulge(index, Math.sign(bulge) * Math.tan(sweep / 4));
                                      }}
                                    />
                                    <label className="curve-select">
                                      <span>Direction</span>
                                      <select
                                        aria-label={`Direction · segment ${index + 1}`}
                                        value={bulge > 0 ? 'ccw' : 'cw'}
                                        onChange={(event) =>
                                          updateBulge(
                                            index,
                                            Math.abs(bulge) *
                                              (event.target.value === 'ccw' ? 1 : -1),
                                          )
                                        }
                                      >
                                        <option value="ccw">Counterclockwise</option>
                                        <option value="cw">Clockwise</option>
                                      </select>
                                    </label>
                                    <p className="curve-note">
                                      Sweep {precision((Math.abs(arc.sweep) * 180) / Math.PI)}° ·
                                      radius must be at least {precision(chord / 2)} {unit}.
                                    </p>
                                  </>
                                )}
                              </div>
                            );
                          })}
                      </div>
                    </details>
                  )}
                  <div className="inspector-object-actions">
                    <button onClick={duplicateSelected}>
                      <Copy size={14} />
                      Duplicate
                    </button>
                    <button
                      className="danger-text"
                      onClick={deleteSelected}
                      aria-label="Delete selected feature"
                    >
                      <Trash2 size={14} />
                      Delete
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="inspector-tool-heading">
                    <span className="eyebrow">DRAWING TOOL</span>
                    <h2>{TOOL_INFO[tool].name}</h2>
                    <p>{TOOL_INFO[tool].hint}</p>
                  </div>
                  {tool === 'grade' && (
                    <GradeCheckPanel
                      controls={gradeControls}
                      unit={unit}
                      onClear={() => setGradeControls([])}
                    />
                  )}
                  {!['select', 'pan', 'grade'].includes(tool) && (
                    <>
                      <NumericField
                        label="Drawing elevation"
                        value={elevation}
                        suffix={unit}
                        onCommit={setElevation}
                        testId="drawing-elevation"
                      />
                      <PrecisionEntry
                        anchor={placementAnchor}
                        elevation={elevation}
                        unit={unit}
                        onPlace={(point) => canvas.current?.place(point)}
                      />
                      <details className="vertex-details snap-options">
                        <summary>Object snap settings</summary>
                        <div>
                          <label>
                            <input
                              type="checkbox"
                              checked={matchSnapElevation}
                              onChange={(event) => setMatchSnapElevation(event.target.checked)}
                            />
                            Match target elevation
                          </label>
                          <label>
                            <input
                              type="checkbox"
                              checked={intersectionSnaps}
                              onChange={(event) => setIntersectionSnaps(event.target.checked)}
                            />
                            Intersection snaps
                          </label>
                          <p className="curve-note">
                            Endpoints, survey points, midpoints, arc centers, and intersections. XY
                            only by default. Match elevation explicitly to acquire source Z;
                            contours and arcs must stay planar. Hold Alt/Option to bypass object
                            snaps. Tab cycles nearby targets.
                          </p>
                        </div>
                      </details>
                      {['polyline', 'contour', 'boundary'].includes(tool) && (
                        <div
                          className="shape-mode segment-mode"
                          role="group"
                          aria-label="Segment type"
                        >
                          <span>Segment type</span>
                          <div>
                            <button
                              className={segmentMode === 'line' ? 'active' : ''}
                              aria-pressed={segmentMode === 'line'}
                              data-testid="segment-line"
                              title="Straight segments (S)"
                              onClick={() => setSegmentMode('line')}
                            >
                              Line
                            </button>
                            <button
                              className={segmentMode === 'arc' ? 'active' : ''}
                              aria-pressed={segmentMode === 'arc'}
                              data-testid="segment-arc"
                              title="Circular arcs through three points (A)"
                              onClick={() => setSegmentMode('arc')}
                            >
                              Arc (3 points)
                            </button>
                          </div>
                          <p className="curve-note">
                            {segmentMode === 'arc'
                              ? 'Click start, a point on the curve, then end. Continue with another through point and end, or switch to Line.'
                              : 'Click each endpoint. Switch to Arc to add a circular segment to the same path.'}
                          </p>
                        </div>
                      )}
                      {(tool === 'boundary' || tool === 'boundary-rect') && (
                        <div className="shape-mode">
                          <span>Boundary shape</span>
                          <div>
                            <button
                              className={tool === 'boundary' ? 'active' : ''}
                              onClick={() => setTool('boundary')}
                            >
                              <Pentagon size={14} />
                              Polygon
                            </button>
                            <button
                              className={tool === 'boundary-rect' ? 'active' : ''}
                              onClick={() => setTool('boundary-rect')}
                            >
                              <Square size={14} />
                              Rectangle
                            </button>
                          </div>
                        </div>
                      )}
                      {tool === 'contour' && (
                        <div className="elevation-step-buttons">
                          <button
                            onClick={() =>
                              setElevation(elevation - project.settings.contourInterval)
                            }
                          >
                            − {project.settings.contourInterval} {unit}
                          </button>
                          <button
                            onClick={() =>
                              setElevation(elevation + project.settings.contourInterval)
                            }
                          >
                            <Plus size={13} />
                            {project.settings.contourInterval} {unit}
                          </button>
                        </div>
                      )}
                      <div className="drawing-note">
                        <Crosshair size={15} />
                        <p>Elevations are preserved in your Civil 3D DXF export.</p>
                      </div>
                    </>
                  )}
                  {tool === 'select' && (
                    <div className="inspector-empty">
                      <MousePointer2 size={30} strokeWidth={1} />
                      <p>
                        Select a feature on the plan
                        <br />
                        to edit its properties.
                      </p>
                      <button onClick={() => setTab('features')}>
                        Browse {project.entities.length} features
                        <ArrowUpRight size={12} />
                      </button>
                    </div>
                  )}
                  <div className="inspector-section-heading settings-heading">
                    <Grid2X2 size={14} />
                    <span>DRAWING SETTINGS</span>
                  </div>
                  <NumericField
                    label="Grid spacing"
                    value={project.settings.gridSize}
                    min={0.001}
                    suffix={unit}
                    onCommit={(gridSize) => patchSettings({ gridSize })}
                  />
                  <NumericField
                    label="Contour step"
                    value={project.settings.contourInterval}
                    min={0.001}
                    suffix={unit}
                    onCommit={(contourInterval) => patchSettings({ contourInterval })}
                  />
                  <div className="inspector-scope-note">
                    <span className="eyebrow">VERSION 0</span>
                    <p>
                      Draw and edit elevated linework. Automated surface grading is coming in a
                      later version.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}
          <div className="inspector-export-note">
            <Check size={13} />
            <span>All drawing tools support DXF export</span>
          </div>
        </aside>
      </div>
      <footer className="workspace-statusbar">
        <div className="tool-help">
          <span className="status-dot" />
          <span>{TOOL_INFO[tool].hint}</span>
        </div>
        <div className="coordinate-readout">
          <span>
            E <strong>{cursor ? precision(cursor.x) : '—'}</strong>
          </span>
          <span>
            N <strong>{cursor ? precision(cursor.y) : '—'}</strong>
          </span>
          <span>
            Z{' '}
            <strong>
              {tool === 'grade' ? (cursor ? precision(cursor.z) : '—') : precision(elevation)}
            </strong>
          </span>
          <span className="coordinate-unit">{unit}</span>
        </div>
      </footer>
      {referenceImport && (
        <ImportReferenceDialog
          project={project}
          onClose={() => setReferenceImport(false)}
          onApply={(next) => {
            if (commitProject(next)) {
              setReferenceImport(false);
              setTab('features');
            }
          }}
        />
      )}
    </main>
  );
}

export default Workspace;
