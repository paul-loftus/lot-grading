# Layer management and review annotations

[Research index](../README.md) · [Professional priorities](../14-professional-feature-priorities/README.md) · [User guide](../../docs/LAYERS.md)

Implementation decisions for priority 6, **November 19, 2026**. This extends the existing drawing workspace and preserves its compact engineering interface.

## Layer semantics

Use one case-insensitive layer key across proposed features, imported groups and review annotations. Saved layer definitions hold visible/locked/dimmed flags, explicit DXF inclusion, purpose and CAD color. Source-group Show/DXF gates still apply independently. References remain read-only even if their layer is unlocked.

Isolation is a temporary filter, not a mutation of saved layer visibility or output scope. Hidden objects do not render, snap or enter editable selection. Visible locked geometry supports snaps/checks but every geometry-edit entry point rejects it. Creating on a hidden/locked target preserves the draft for correction. This avoids confusing disappearance with deletion or with an intended delivery exclusion.

DXF uses layer flag bit 4 for locks and positive color indices for included layers. Plan Show/Dim/opacity are not encoded as CAD layer-off state. The DXF plotting flag is also distinct from actually omitting geometry, so the application's explicit DXF exclusion filters the delivered objects rather than merely marking them non-plotting. [Autodesk LAYER group codes](https://help.autodesk.com/cloudhelp/2020/ENU/AutoCAD-DXF/files/GUID-D94802B0-8BE8-4AC9-8054-17197688AFDB.htm).

## Labels, dimensions and control identity

Feature label positions use offsets from the first vertex, in drawing units. Screen collision suppression is a bounded spatial-grid pass; it never changes persisted positions or delivery. Selected labels and review notes receive priority. The screen retains a minimum readable font size without changing the CAD text height.

Review controls refer to an entity ID plus a vertex, actual segment midpoint or arc center. They are evaluated from current source geometry. Intersections stay temporary because competing-source identity and Z are not a single persistent control. Percent grade uses the existing horizontal-run calculation; a lightweight dimension displays that same XY distance.

Structural vertex edits on schema 4 features assign a new topology identity. Notes with incompatible layouts or deleted controls remain inspectable but cannot be exported while included. This intentionally favors an explicit repair over silently rebinding an index to a different vertex. Undo restores the corresponding identity. Coordinate/Z changes keep identity and update the measurement.

Static LINE and TEXT entities are a bounded first handoff, with linework at control A's Z and no modification of the control geometry. TEXT uses world insertion coordinates, explicit height and escaped ASCII content. These are not native associative CAD dimensions or Civil 3D surface labels. [Autodesk TEXT group codes](https://help.autodesk.com/cloudhelp/2023/ENU/AutoCAD-DXF/files/GUID-62E5383D-8A14-47B4-BFC4-35824CAE8363.htm).

## Persistence and verification

Project schema 4 protects the new semantics from older readers. Legacy schemas stay readable; existing CAD geometry fixtures keep their output. Exchange contract 3 adds defined optional layer/annotation output while retaining AC1027 and the global coordinate/units policy.

Core tests cover state combinations, lock enforcement, case-insensitive names, source preservation, label placement, live values, topology invalidation, malformed data and serialization. Browser/native tests cover the actual controls, draft correction, picking, dragging, Undo/Redo and working-file reopen. Fresh CAD fixtures in meters/international feet/US survey feet are independently read and audited for literal coordinates, layers/flags/colors, text placement, dimensions and downhill arrows. Current Windows/Intel Mac and actual Civil 3D receiving evidence remain separate requirements.

Pilot questions remain: which layer presets offices use, preferred annotation precision/text sizes, and whether native CAD dimensions are needed before surface work. Feature 7—fixed/relative elevation controls and building-pad relationships—remains unimplemented.
