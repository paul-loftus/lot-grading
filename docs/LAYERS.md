# Layers and review annotations

[Tutorial](tutorial/README.md) · [Geometry editing](EDITING.md) · [Civil 3D exchange](CIVIL3D.md)

Open **Layers** or **Notes** in the drawing inspector. These tools use the same compact workspace as drawing and grading. Changes to saved settings, labels, and annotations support Undo/Redo and working-file/recovery saves.

## Layer controls

Layers use CAD's case-insensitive names: `FG` and `fg` share controls. A layer can contain proposed objects, reference objects, and review notes. Search by name or filter its purpose: survey, existing, proposed, building, or checks. Purposes organize the list and isolation; they do not change coordinates or grading behavior.

| Control | Plan and editing behavior | DXF behavior |
| --- | --- | --- |
| **Show** | Hides/shows geometry, labels, selection targets and snaps | Does not change inclusion; included layers open on in CAD |
| **Lock** | Proposed features cannot be selected for editing, moved, graded, copied or deleted; visible controls still snap and measure | Included CAD layers carry their lock flag |
| **Dim** | Reduces opacity without changing snapping or editing permission | No change |
| **DXF** | No change to plan visibility | Explicitly includes/excludes the layer's geometry, feature labels and notes |
| **Purpose / color** | Organizes the list and changes configured layer colors | CAD receives the selected color index |
| **Isolate layer / purpose** | Temporarily restricts the plan and editable selection to those layers | No change |

**Restore isolation** returns to the saved visibility settings. It does not show layers whose Show checkbox is off. Isolation is session state; it does not travel in a project file. Hidden/locked geometry is removed from the editable selection, including Select all and window/crossing selection. Imported sources always remain read-only, regardless of their layer Lock checkbox.

Reference **Show reference** and layer **Show** must both be enabled for that source geometry to appear or snap. Reference **Include in DXF** and layer **DXF** must both be enabled for it to be delivered. Original source bytes, point records, units and alignment information stay intact.

## Drawing on a layer

Enter a unique **New layer** name and click **Add layer**, or expand an existing layer. **Use for drawing** makes it the target for subsequent drawing tools. **Use tool default** restores each tool's normal layer. A current layer is a session choice; assigning it does not move existing objects between layers.

A hidden, locked, or isolated-out target blocks creation and explains why. A rejected finish keeps the pending draft. Unlock the layer or choose a writable target and finish again. Layer changes cancel an active grip/group/label drag, preserving committed geometry; they retain unfinished line/arc drafts. Escape still cancels the draft explicitly.

## Dimming, contours and label density

- **Reference opacity** dims visible references while retaining their original coordinates and snap elevations.
- **Major contour every** emphasizes each chosen number of contour intervals, relative to elevation zero. For a 1-foot contour interval and every 5 intervals, elevations 100 and 105 are major; 101 is minor. Off-interval contours retain their exact Z and receive minor styling. This is presentation of manually drawn contours, not a terrain generator.
- **All labels**, **Reduce overlaps** and **Hide plan labels** control screen clutter. Reduced mode prioritizes selected features and review notes, then suppresses overlapping labels in the current view. It does not change saved positions or remove labels from DXF. CAD inclusion stays explicit.

Major/minor lineweights are delivered with the contour objects. Configured layer colors use standard CAD color indices; the UI offers the common colors and retains other valid indices already present in a file.

## Move a spot, contour or feature label

In **Select**, drag a proposed feature's label. Only its label position changes. Its offsets are saved relative to the first vertex, in project units; Z remains that vertex's Z. Moving or copying the feature carries its placed label with it. Reference labels stay read-only.

For keyboard entry, select a feature and expand **Label layout**. **Place movable label** creates a saved position; edit **Label offset X/Y** and **Label text height** as needed. The plan keeps a readable minimum text size, while CAD receives the specified world-unit height. **Show label** controls that feature's label in the plan and DXF. **Reset automatic label** removes its saved placement.

Automatic spot labels retain the existing DXF behavior. Automatic contour/name labels are plan-only; explicitly placed labels are also delivered as TEXT. Moving text or hiding plan labels never changes the feature's geometry or stored elevations. Fit includes visible placed label anchors and review linework.

## Add a dimension or grade note

1. Open **Notes** and click **Pick annotation controls**.
2. Pick A and B on existing vertices, true midpoints, or arc centers. The tool acquires source XYZ, including visible locked controls. Tab cycles competing snap targets. Persistent notes do not use intersections; those remain available for temporary Grade checks.
3. Click **Add dimension** or **Add grade note**. Repeat control picking to add another note. They use the `CHECK-DIMS` / `CHECK-GRADE` layers, which must be visible and unlocked when adding.
4. In Select, drag the note text to position it, or select its Notes row and edit **Annotation offset X/Y** and text height. Notes can be included/excluded from DXF individually or removed with **Delete annotation**.

Dimensions measure **horizontal XY distance** in project units, not the 3D chord or terrain length. Grade notes show signed B−A rise over XY run; their arrows point downhill between those supplied controls. Grade and dimension defaults use opposite sides of the baseline. Neither operation checks terrain flow, drainage capacity or design compliance. Annotation linework lies in the plan plane at A's Z; it is not an additional grading breakline.

Notes follow their source controls when coordinates/elevations move. Copying selected drawing features creates independent geometry/feature labels; it does not duplicate the separate review notes onto new IDs.

### When controls change structurally

Deleting a source object/reference, inserting/removing vertices, or removing a referenced arc center can make a note unresolved. It stays in Notes with a review message and loses its plan graphic. **An included unresolved note blocks DXF export**, so an old measurement is never delivered as current.

Undo can restore the matching vertex layout. After an intentional structural edit, recreate the affected notes or delete/exclude them explicitly. Reaching the same vertex count through later edits does not silently reactivate old indices. Ordinary coordinate or grade edits retain the same controls and update their measurements.

Hiding a source layer does not invalidate an existing note: its controls are still in the project. Notes have their own layer visibility and export scope. Hiding an invalid note on screen does not bypass the export check; exclude it explicitly if it should not be delivered.

## File and CAD behavior

Using saved layer settings, label placement, or review notes upgrades the portable project to **schema 4**. This build opens schemas 1–4. Older builds reject schema 4 instead of dropping locks or annotations. Importing another source into a schema 4 project retains its layer/note settings. Projects support up to 10,000 layer definitions and 1,000 review annotations within the existing file-size limit.

DXF remains ASCII R2013 / AC1027. Exchange contract 3 adds layer flags/colors, contour lineweights, placed TEXT labels, and static LINE/TEXT review annotations. Legacy fixtures retain their output. Notes update inside LotGrade; the exported text/lines are static CAD entities, not native associative DIMENSION objects, Civil 3D labels or a TIN. Re-export after a design revision.

Independent CAD-reader tests check real output, literal XYZ, layer inclusion/locks/colors, label locations, contour styles, dimension distance and arrow direction in all three supported units. The separate real Civil 3D 2025 receiving test remains required.
