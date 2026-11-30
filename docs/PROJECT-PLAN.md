# Current project plan

[Main README](../README.md) · [Development](DEVELOPMENT.md) · [Ranked backlog](../research/14-professional-feature-priorities/README.md) · [Verification evidence](V0-ACCEPTANCE.md)

Reviewed **November 30, 2026** against the local code and working tree. This is the starting point for future work. The numbered backlog supplies the rationale; this document supplies the current state, next task, and route to the product goal. Dates record observations, not delivery promises.

## Product goal

Make residential lot grading faster and easier for civil/site designers in a focused desktop workspace, while preserving a dependable handoff to **Civil 3D 2025**. Keep the interface compact and suited to precise engineering work. Support macOS and Windows with the existing Electron, React, and TypeScript application.

The larger goal is to generate grading contours from an inspectable finished-ground surface. Today, LotGrade draws and edits elevated linework; its contours are manual. Work toward one complete detached-home workflow first, then expand to townhouses and apartment sites once shared controls and larger-site behavior are defined and tested.

The intended workflow is: **import survey → establish controls → design pad/driveway/yard → build and review ground → export a matching revision to Civil 3D**.

## Current state and evidence

| Area                   | State at this review                                                                                             | Where to look                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Features 1–4           | Precision placement/snaps, reference import, working-file recovery, and explicit grade checks/edits exist        | [Tutorial](tutorial/README.md), [import](IMPORT.md), [files](FILES.md), [grades](GRADES.md) |
| Feature 5              | Vertex grips, insertion/removal, group edits and selection, plus the compact engineering UI, exist locally       | [Geometry editing](EDITING.md)                                                              |
| Feature 6              | Layer display/lock/export controls, isolation, movable labels, and live dimensions/grade notes exist locally     | [Layers and review notes](LAYERS.md)                                                        |
| Feature 7              | Fixed/relative elevations and building-pad relationships are **not started**                                     | Next-task definition below                                                                  |
| Features 8–12          | Surfaces, surface handoff, grading assistance, sections/quantities, and repeat-lot workflows are **not started** | Delivery sequence below                                                                     |
| File/exchange contract | Reads project schemas 1–4; DXF contract 3 writes ASCII R2013/AC1027 geometry and static review text/linework     | [Development](DEVELOPMENT.md), [Civil 3D](CIVIL3D.md)                                       |

The November 30 release checkpoint is prepared from `47ac453` and includes features 5–6, their tests/guides, and this continuation plan. Use `git log -1` for the commit containing this checkpoint and recheck `git status` before the next edit or release. Feature 7 remains unstarted.

Release verification was rerun on **November 30**: **203 unit tests, 39 browser/native workflows, and 14 independent CAD-reader checks** passed, along with typechecking, production build, and formatting. See the [acceptance record](V0-ACCEPTANCE.md) for provenance and limits.

Current Windows/Intel Mac verification for these later changes and the actual Civil 3D 2025 receiving check remain outstanding. Older native CI evidence applies to its recorded revision. No TIN, generated contours, LandXML surface exchange, terrain drainage analysis, or cut/fill implementation exists yet.

## Next feature: 7 — elevation controls and building-pad relationships

**User result:** change a floor or pad control, preview the linked elevations, see conflicts, and apply one coherent revision while surveyed street and boundary controls stay fixed.

Start with explicit, deterministic elevation relationships. Do not introduce a general grading optimizer or surface engine in this feature.

### First useful scope

- Named controls with distinct **fixed**, **adjustable within explicit bounds**, and **derived from another control plus an offset** behavior. An adjustable control is permission for a deliberate bounded edit; it is not a background solver.
- Separate finished floor, pad, garage slab, threshold, and adjacent finished-ground values. Use explicit signed offsets in project units; provide no assumed universal design offsets or compliance defaults.
- Explicit bindings from controls to supported proposed geometry. Snapping or coincident coordinates must not create a persistent relationship. Imported survey controls can supply read-only values.
- A preview listing changed elevations, affected objects, held controls, and conflicts. Apply all accepted effects as one undoable action, or retain the existing project when the candidate is invalid.
- Detect dependency cycles, missing/stale targets, incompatible assignments, out-of-bounds values, and conflicts with fixed or locked targets. Keep lot boundaries, protected edges, and future grading limits conceptually distinct.

### Implementation order

1. **Specify the control model and a synthetic fixture.** Write down what is fixed, what may change, how a relationship binds to geometry, and what deletion/copy/topology edits do. Reuse the existing topology-safety approach where appropriate; annotation indices alone are not durable semantic control IDs.
2. **Build a pure core evaluator.** Resolve the dependency graph in a deterministic order, detect cycles/missing references, and return a candidate with located diagnostics. Keep the accepted project unchanged during evaluation. Reuse grade math for adjacent-edge effects rather than duplicating it in the UI.
3. **Define the mutation boundary.** Audit numeric property edits, grade edits, vertex/group edits, copies, deletion, and import. Each must preserve relationships or report a conflict. No indirect mutation of read-only references or protected targets. Preserve constant-Z requirements for contours and curved paths.
4. **Add saved semantics deliberately.** Define the next schema before introducing persistent controls so older builds reject unsupported semantics. Preserve reading of schemas 1–4. Include relationships in validation, Undo/Redo, working files, portable files, recovery snapshots, and source-preservation checks.
5. **Add a compact controls interface.** Create/bind controls, show named relationships and units, preview effects, then Apply or Cancel. Fixed control status must be distinguishable from layer locks; both participate in validation.
6. **Keep DXF explicit.** Export accepted resolved geometry through the existing route. Do not imply that DXF stores LotGrade's dependency graph. Verify that live notes follow changed controls and that previews never enter saved/exported geometry.
7. **Complete the acceptance example and documentation.** Record actual results, update the tutorial/backlog, and leave the next surface task scoped before moving on.

These are the proposed implementation steps. Final data structures and supported bindings should be decided from the current code when feature 7 is requested.

### Completion example and tests

Use a synthetic lot with a fixed street benchmark, separate floor/pad/garage/threshold controls, a proposed driveway, and live review notes. Increase the floor control by a known amount. Linked offsets must resolve exactly, the street benchmark and original source bytes must stay unchanged, and the preview must identify affected grades or incompatible inputs. Apply once, Undo once, Redo, save, restart, reopen, and compare actual exported XYZ.

Test cycles, missing/deleted controls, competing assignments, bounds, locked targets, vertex insertion/removal, copies, all supported units, large coordinates, planar arcs, and legacy file reads. Check failures against explicit expected values rather than reproducing the evaluator's algorithm in assertions.

## Route from drafting to generated grading contours

| Priority        | Build next                                                                                                           | Dependency and completion evidence                                                                                                                                     |
| --------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 7 · Controls    | Fixed/relative elevations and pad relationships                                                                      | One deliberate revision updates linked elevations, preserves held controls, and survives save/reopen/export                                                            |
| 8 · Surfaces    | Separate existing/proposed surfaces, boundaries/holes, constrained breaklines, point queries, and generated contours | Begin with an analytic plane and explicit faces; then a bounded detached-home case. Verify constraints, domain, queried elevations, and contour topology independently |
| 9 · Handoff     | Matching DXF/LandXML surface package with revision, units, coordinate context, and provenance                        | Prototype face-preserving exchange during feature 8. Validate a trusted pinned LandXML schema and run an actual Civil 3D 2025 face/domain/control comparison           |
| 10 · Assistance | Bounded yard, driveway, swale and tie-in operations with located conflicts                                           | Require valid surfaces, explicit outlets and grading limits. Verify fixed controls, supported corner behavior, coverage, and failure cases before adding optimization  |
| 11 · Review     | Profiles, sections, and cut/fill over a declared common domain                                                       | Require accepted existing/proposed surfaces; verify analytic sections and separate cut/fill values, exclusions, and uncovered areas                                    |
| 12 · Reuse      | Office templates, house/pad assemblies, and repeat-lot workflows                                                     | Base the first templates on observed repetition. Define shared boundary ownership and whole-row/site tests before expanding housing types                              |

For feature 8, first evaluate a constrained-mesh backend behind a small interface in the current architecture. The original C#/WPF/native-library suggestions are research candidates, not a decision to replace the working application. Record correctness, license, deployment, and performance evidence before selecting a backend. Keep compute independent of rendering; move costly work off the UI thread when the surface workload requires it.

Build contours from the accepted surface, not a second unrelated interpolation. Preserve exact source arcs; any mesh approximation needs its own documented tolerance. Keep manual and derived contours distinct. Track input/result revisions, mark results stale after edits, and preserve the last accepted result when rebuilding fails. Cover planes, holes, breaklines, saddles, plateaus, incompatible crossing elevations, and large-coordinate cases before claiming the surface is dependable. The [surface-engine research](../research/03-surface-and-contour-engine/README.md) and [coordinate contract](../research/07-data-and-coordinates/README.md) contain the detailed starting points.

## Release and usability work alongside the features

- **Civil 3D 2025 receiving:** run the existing [receiving checklist](CIVIL3D.md#receiving-checklist) on an actual installation. Retain exact build, source revision, synthetic files, unit/XYZ/arc/layer checks, and AUDIT results. Existing access is an evidence gap, not a reason to block independent development.
- **Native verification:** run the existing platform matrix for the revision being released, including packaged-executable save/open/export checks. Plan signing/installers when pilot distribution is the task.
- **Real workflow feedback:** observe a practicing designer using a permitted lot dataset. Measure preparation, drawing/revisions, checking, export cleanup, and recovery separately. Use findings to refine the backlog and interface density; do not claim a measured speed benefit from automated tests.
- **Scope control:** finish one coherent feature and its evidence before expanding. Keep direct DWG, broad collaboration, unrestricted curves, whole-site optimization, and hydraulic modeling as separate later decisions.

## How to resume and record progress

1. Read this plan, the latest user request, and the relevant feature guide. Inspect `git status`, local diffs, and the actual implementation before choosing the next task.
2. For “implement the next feature,” start with **feature 7** until a newer checkpoint or the user changes that priority. Inspect `src/core/types.ts`, `project.ts`, `grade.ts`, `editing.ts`, `annotations.ts`, and `src/components/Workspace.tsx` for the model, validation, transaction/history, and relationship interactions.
3. Keep geometry/calculations in `src/core`, interaction in `src/components`, and native file operations behind the existing `desktop` boundary. Use synthetic fixtures and isolated test profiles.
4. For model, geometry, persistence, or export changes, run `npm run check`, `npm run format:check`, `npm run test:interop`, and the relevant browser/native workflows. Finish with the full application suite when shared workspace behavior changes. For documentation-only edits, check diffs and local links; do not relabel old test results as fresh evidence.
5. Update this file's state/next task, the relevant guide, the ranked backlog, and [acceptance evidence](V0-ACCEPTANCE.md) after a milestone. Record what passed, on which revision/platform, and what is still pending. Inspect the exact publishable diff before any authorized commit or push.

Next concrete task when implementation resumes: **define feature 7's control/binding model and one fixed-street, linked-floor/threshold preview fixture before adding UI controls**.
