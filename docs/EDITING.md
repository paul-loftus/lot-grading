# Geometry editing

[Tutorial](tutorial/README.md) · [Development](DEVELOPMENT.md) · [Grade controls](GRADES.md)

Choose **Select** (`V`) before editing. All operations below apply to proposed drawing features; imported references stay locked. Changes preserve project units and source coordinates. Each accepted action is one Undo/Redo step.

## Selection

- Click a feature to select it. **Shift-click** adds or removes individual features, both in the plan and the Features list. Shift-click in the Features list keeps that list open for selecting more rows; switch to Properties when ready.
- Drag **empty plan space left to right** for a solid blue window: only features wholly inside it are selected. Curved extrema count, rather than just the endpoints.
- Drag **right to left** for a dashed green crossing window: features with a vertex or actual path crossing the window are selected. An arc's empty bounding-box corners are not hits. This tests linework, not the interior of a closed footprint.
- Hold Shift while drawing a window to add its hits. `Command/Ctrl+A` outside a text field selects all proposed features. `Esc` clears selection and cancels an active drag.

## Move and copy features

Drag a selected edge or a closed feature's interior to move the selected group. The drawing grid rounds the displacement when Grid snap is on. Release to commit; Escape or pointer cancellation discards the preview. Object snapping during group translation remains a later refinement.

For an exact displacement, enter **Δ X** and **Δ Y** in Selection and click **Move selection** or **Copy selection**. Values use project units and world axes: positive X is east/right, positive Y north/up. These exact values bypass the grid. Copy creates independent feature IDs and selects the new group; originals remain intact. Z, names/layers, closure, and circular bulges are retained. The existing Duplicate command applies a two-grid-step X/right and Y/down offset.

Delete/Backspace removes the selected proposed features together. Input fields retain their usual text-editing shortcuts.

## Vertex grips

With one feature selected, drag a square vertex grip to change XY. It retains that vertex's existing Z, including when snapping to a different-height reference. Object snaps apply in XY; Tab/Shift+Tab cycles nearby targets and Alt/Option temporarily bypasses them. Grid snap applies when no object target is acquired. Contours and curved paths keep their existing common Z. Moving an arc endpoint retains its signed circular sweep; the resulting circle changes with the endpoint.

Changing an endpoint to make an arc degenerate, exceed the coordinate range, or otherwise invalidate the feature is rejected when released. The original geometry remains intact. Other features with matching coordinates remain independent; this is not a persistent connection constraint. Use Vertex coordinates for keyboard entry and Z changes.

## Insert and remove vertices

Open **Vertex editing**, choose a vertex, then:

- **Insert midpoint** splits its outgoing segment. A straight segment interpolates X/Y/Z; an arc splits at its true arc midpoint into two exact circular segments on the same circle. On a closed path, the final vertex selects the closing edge. The final vertex of an open path has no outgoing segment.
- **Remove vertex** connects its surviving neighbors with a straight segment and preserves their XYZ. It refuses to leave fewer than two open-path or three closed-path vertices, and spots cannot lose their only point.
- A vertex touching either adjacent arc cannot be removed automatically. The message asks you to straighten the affected segments explicitly first; removing it never silently replaces an arc with a chord.

The current building creation tool still draws rectangles; moving/inserting its grips can form a general closed building footprint. Join/break, trim/extend, offset, rotate, fillet and tangent constraints remain later editing work.

## Saving and CAD exchange

Committed geometry uses the existing project schemas and DXF contract. Selection windows, grip previews and group displacement inputs are session state. Save/export sees committed geometry only. The independent CAD check exercises actual midpoint/grip/removal/group operations and compares literal global XYZ, unique IDs and reconstructed circles in fresh DXF output. The separate Civil 3D 2025 receiving check remains required.
