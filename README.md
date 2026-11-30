# LotGrade · v0

A focused **macOS and Windows desktop drawing workspace** for residential lots. Create and manage local projects, draw elevated linework, save portable project files, and export a DXF drawing for AutoCAD / Civil 3D.

The primary export target is **Civil 3D 2025**. Baseline native Windows, Intel Mac, and Apple Silicon Mac test evidence is recorded in the [acceptance checklist](docs/V0-ACCEPTANCE.md); later changes must pass the same checks. The separate receiving check in Civil 3D 2025 is still required.

## Run the desktop app

Requires Node.js **22.12 or newer** and npm. From this folder:

```sh
npm ci
npm start
```

`npm start` builds and launches the desktop application. No server, account, or Python runtime is needed to use the app. Committed edits automatically save to the local library. On desktop, **Save project as…** chooses and associates a working `.lotgrade` file; **Save project** updates it, while **Save a copy…** leaves that association unchanged. The file-status strip shows the location and unsaved/conflict state. See [working files and recovery](docs/FILES.md).

For a browser development preview, run `npm run dev` and open the local address it prints. Browser projects are stored in that browser, separately from desktop projects. Use `.lotgrade` copies to move projects between environments or computers.

For step-by-step drawing instructions, follow the **[LotGrade tutorial](docs/tutorial/README.md)**. It covers a practice lot, lines, true circular arcs, contour elevations, exact endpoint connections, editing, saving, and DXF export, with a keyboard reference and troubleshooting tips.

## What works in v0

- Project library: create, open, search, sort, rename, duplicate, delete with confirmation, and import saved project files.
- Drawing tools: polylines, constant-elevation contours, polygon/rectangular lot boundaries, building rectangles, and spot elevations.
- Curves: mix straight and exact three-point circular arc segments in polylines, contours, and polygon boundaries; edit segment radius/direction and retain true curves in DXF.
- [Geometry editing](docs/EDITING.md): vertex grips, exact line/arc midpoint insertion, guarded removal, Shift/window/crossing selection, and undoable group move/copy/delete. Numeric elevation/vertex editing, custom DXF layers, pan, zoom, and fit drawing remain available.
- [Layers and review notes](docs/LAYERS.md): show/lock/dim/isolate layers, explicit DXF scope, drawing layers, major/minor contours, movable labels, and live two-control dimensions/grade notes.
- Precision placement: endpoint/point/midpoint/arc-center/intersection snaps with visible targets, optional source-elevation acquisition, and exact coordinate or survey-bearing/distance entry during drawing.
- [Grade checks and edits](docs/GRADES.md): measure supplied control elevations with signed percent/H:V/downhill arrows, or preview an undoable straight-polyline grade edit while holding either endpoint.
- [Survey/reference import](docs/IMPORT.md): preview a documented DXF subset or mapped CSV/text points, confirm units/alignment, retain original sources, and snap to locked references with explicit DXF inclusion.
- Local saving, portable `.lotgrade` save/open, and elevation-preserving **DXF R2013 export** for every available drawing tool.
- File handling: visible desktop working paths, recent files/folders, Finder/Explorer reveal, moved-file relinking, external-change checks, bounded revisions, and recovery as a separate project copy.
- Explicit meters, international feet, and US survey feet; exported coordinates remain in project units with no origin shift or Z flattening.

Explore the included example from the project dashboard. It is illustrative linework, not an engineered grading design.

Curved features use one elevation for the whole path. Varying-elevation straight polylines remain supported. Arbitrary splines, automatic contour smoothing, and tangent constraints are later features; existing drawings are not automatically converted to curves.

Curve-bearing `.lotgrade` files use at least project schema 2 and require this curve-capable application. Legacy schema 1 drawings still open. The original `rev-0` tag and its older bundles reject schema 2 instead of silently replacing curves with straight segments.

Projects with imported sources use at least schema 3 to preserve locked references and original files. Saved layer controls and annotations use schema 4. The current build reads schemas 1–4; older builds reject unsupported versions. See the [import guide](docs/IMPORT.md) and [layer/annotation guide](docs/LAYERS.md).

The matching [sample project and DXF](examples/README.md) include known coordinates and elevations for a real Civil 3D receiving check.

## Civil 3D export is a release requirement

**Export DXF** writes the current in-memory project through the same export module on both platforms. A project-library save failure does not prevent saving a portable copy or exporting valid work.

The export contract has type-level coverage for every drawing kind, frozen geometry/unit fixtures, regression tests, and an **independent ezdxf reader** that verifies fresh output. CI runs these checks and desktop workflows on macOS Apple Silicon, macOS Intel, and Windows before publishing build artifacts. Packaging also runs the export checks. See [Civil 3D import instructions and limits](docs/CIVIL3D.md) and the [development/export-change policy](docs/DEVELOPMENT.md).

These checks guard against regressions; they do not replace actual receiving tests in Civil 3D. No native Civil 3D import is claimed until that validation is recorded. DXF contains elevated drawing entities and static labels; it is not a native Civil 3D TIN or live grading model.

## Build desktop bundles

The build-time independent-reader gate requires Python 3.10+ and ezdxf. Create a local test environment first:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
```

On Windows, use `python -m venv .venv` and `.venv\Scripts\python -m pip install -r requirements-dev.txt`. The gate discovers this environment automatically; `PYTHON` can override it.

```sh
npm run package -- --platform=darwin --arch=arm64
npm run package -- --platform=darwin --arch=x64
npm run package -- --platform=win32 --arch=x64
```

Bundles appear in `release/`. On macOS, open `LotGrade.app`. On Windows, open `LotGrade.exe` from its complete application folder; do not copy the EXE by itself. V0 bundles are unsigned development builds. macOS signing/notarization and Windows installer distribution are later release tasks.

## Validate changes

```sh
npm run check
npm run test:interop
npx playwright install chromium
npm run test:e2e
```

After installing the independent reader, run `npm run setup:hooks` to require the build and DXF checks before local Git pushes. CI runs the native matrix separately; required-check enforcement is controlled by GitHub repository rules, not by the workflow file alone.

The end-to-end suite exercises project management, every drawing tool, editing, undo/redo, project save/open, export, and native desktop persistence/dialogs. The CI also launches each packaged executable. [V0 acceptance checklist](docs/V0-ACCEPTANCE.md) records verification scope and remaining manual checks.

## Scope and next steps

Start with the **[current project plan](docs/PROJECT-PLAN.md)** for implemented scope, remaining verification, the next task, and how to resume development. Features 1–6 now provide the drafting foundation. **Feature 7, fixed/relative elevation controls and building-pad relationships, is next**; terrain surfaces and generated contours follow it. The [professional workflow roadmap](research/14-professional-feature-priorities/README.md) preserves the ranked backlog and rationale.

V0 is the drawing and exchange foundation. Automated grading, terrain import/triangulation, drainage validation, earthwork volumes, and LandXML surface export require subsequent engineering work. The architecture keeps the model, project persistence, drawing workspace, and CAD exporter separate so those features can grow around the protected exchange contract.

The original product and engineering research is preserved in the [research index](research/README.md), with a later [arcs and curves study](research/13-arcs-and-curves/README.md) documenting the tool and export decisions. Its earlier Windows-first stack recommendation is superseded for this implementation by the explicit macOS + Windows requirement and the Electron/React/TypeScript decision in [development notes](docs/DEVELOPMENT.md).
