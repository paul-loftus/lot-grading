# Cedar Ridge · Lot 07

The single user-facing LotGrade sample is a detailed residential corner-lot drawing. It combines an L-shaped home, attached garage, streets and sidewalks, curved hardscape, manually assigned grading contours, drainage controls, survey references, and live review notes in one editable project.

- **[Open the project](Cedar-Ridge-Lot-07/Cedar-Ridge-Lot-07.lotgrade)** in the current LotGrade build.
- **[Open the matching DXF](Cedar-Ridge-Lot-07/Cedar-Ridge-Lot-07.dxf)** directly in Civil 3D 2025.
- Inspect the **[overview](Cedar-Ridge-Lot-07/overview.png)** and **[house detail](Cedar-Ridge-Lot-07/house-detail.png)**.

All geometry, survey points, and embedded source files are synthetic. The drawing uses **international feet** in an illustrative local grid, with **BM-01 = 102.00 ft**. X/Easting and Y/Northing are stored near 5,000 and 10,000 respectively; screen display does not shift the exported coordinates. No geographic coordinate system or real survey datum is claimed.

## Open and navigate

Run `npm start` from the repository root. Open **Cedar Ridge · Lot 07** in the project register, or choose **Explore an example project** to open the built-in sample. The example has one stable project identity: reopening it should reuse that entry and retain edits instead of creating another sample copy. Use **Open project file** to load the portable file above in another installation.

Start with **Fit drawing**. Cedar Ridge Lane runs across the front, Oak Avenue runs along the west, the house occupies the center, and the curved terrace and deck face the rear yard. A drawing key and design notes sit to the right. Zoom into the house for its porch, steps, windows, garage doors, interior partitions, and deck boards.

## What the drawing contains

| Area                    | What to inspect                                                                                                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Property and streets    | A 180 × 220-foot property with a true 12-foot-radius corner, street curbs, center markings, and a public sidewalk                                                                  |
| Residence and garage    | A single L-shaped home footprint, separate garage slab, covered entry, steps, windows, door swing, and restrained interior detail                                                  |
| Rear and side hardscape | Deck boards, a terrace with a true semicircular end, a curved garden walk, and a separate front approach                                                                           |
| Driveway                | A flared entrance, two varying-elevation edges, profile control, pavement joints, and a live overall grade note                                                                    |
| Proposed contours       | Eight levels from **102.50 to 106.00 ft**, at **0.50-foot intervals**, split into separate paths around the front walk and driveway; major contours are emphasized every 1.00 foot |
| Drainage and landscape  | West/east yard controls, an outlet, a circular rain-garden rim and bottom, an overflow control, and six true circular tree canopies                                                |
| Spot levels             | Named floor, slab, threshold, yard, patio, basin, tie-in, and drainage-control elevations with deliberately placed labels                                                          |
| Source information      | Embedded synthetic CSV survey points and a DXF existing-ground reference, preserving original bytes and import records                                                             |
| Review notes            | Live driveway/swale grade arrows and XY dimensions for the rear property width, lot depth, house depth, and garage width                                                           |
| Drawing presentation    | Layer colors, locked reference/context layers, dimmed existing contours, a drawing key, title, and local-grid notes                                                                |

These are manually specified drawing controls and contours, not the result of an automatic terrain rebuild. Exact planar arcs remain at a common elevation. Sloping driveway and drainage controls use straight 3D polyline segments with their individual vertex elevations retained.

## A practical inspection walkthrough

1. **Inspect source coordinates.** Open **Features**, select the FFE spot or the driveway profile control, and compare its numeric coordinates against the table below. Pan and zoom; the saved XYZ values should remain the same.
2. **Inspect real arcs.** Select the terrace, property corner, or a tree canopy and open **Segments and curves**. Their circular segments are saved as exact bulges, not a chain of short display chords.
3. **Review grades.** In **Notes**, inspect the driveway note. Its A-to-B control order runs from street to garage, so the signed grade is positive while the arrow points downhill toward the street. The two yard notes describe the supplied swale-control segments; they do not establish terrain flow or drainage capacity.
4. **Review dimensions.** The property dimensions read **180 ft** across the rear and **220 ft** along the east side. The home depth is **62 ft**, and the garage front width is **28 ft**. These dimensions measure horizontal XY distance.
5. **Reduce clutter.** In **Layers**, isolate the proposed purpose, hide the existing contours, or adjust reference opacity. Restore isolation afterward. Show/Dim/isolation affect the plan; the separate **DXF** settings control delivery.
6. **Try editing.** Select proposed geometry, move a grip or change a supported elevation, and review the affected live note. Undo the experiment. Moving a label changes its saved placement without moving its source geometry. Structural edits can invalidate a note rather than silently reattach it to a different vertex.
7. **Inspect locked references.** Survey sources stay read-only but visible source controls remain available for snaps and grade checks. Layer locking and source read-only status are separate protections.
8. **Save and export.** Save the working project, reopen it, and export DXF from that accepted revision. Temporary grade checks, edit previews, and screen isolation are not exported as design geometry.

See the [tutorial](../docs/tutorial/README.md), [layer/annotation guide](../docs/LAYERS.md), and [grade guide](../docs/GRADES.md) for control details.

## Known receiving controls

Values below are in international feet and identify actual saved geometry, not screen positions.

| Control / object         |    X |     Y | Z / property                                  |
| ------------------------ | ---: | ----: | --------------------------------------------- |
| FFE spot                 | 5096 | 10126 | **106.75**                                    |
| Garage slab spot         | 5054 | 10080 | **106.25**                                    |
| Entry threshold spot     | 5096 | 10082 | **106.50**                                    |
| Driveway street tie-in   | 5055 | 10000 | **102.15**                                    |
| Driveway garage endpoint | 5055 | 10062 | **106.25**                                    |
| Survey BM-01             | 4986 | 10030 | **102.00**                                    |
| Rear patio spot          | 5102 | 10179 | **106.25**                                    |
| House footprint          |    — |     — | Closed L-shaped polyline at **106.75**        |
| Terrace semicircle       | 5102 | 10163 | Center; radius **22 ft**, common Z **106.25** |
| Property corner arc      | 5012 | 10012 | Center; radius **12 ft**, common Z **102.00** |

The full driveway rise is **4.10 ft over 62 ft of XY run**, approximately **+6.6129%** in the street-to-garage direction. Each selected swale segment has a **−1.00%** A-to-B grade. Labels may use display rounding; inspect raw point values when comparing the transfer.

## Reproduce and check the files

From the repository root:

```sh
node --import tsx scripts/generate-showcase-sources.ts
node --import tsx scripts/generate-example.ts
python scripts/verify-showcase.py
```

Use the Python interpreter with the development `ezdxf` dependency installed; for example, `.venv/bin/python` on macOS. The source generator recreates only the synthetic embedded CSV/DXF attachments. The sample generator writes the portable project and DXF from the same model with fixed identities and timestamps. Screenshots show the app and are captured separately.

The dedicated showcase reader checks this sample independently. The historical frozen receiving fixture remains under `tests/fixtures/export/legacy-receiving/` solely as regression data; it is not another sample project in the application. Use the [validation commands](../README.md#validate-changes) to check the current revision.

## Civil 3D handoff

Open the DXF directly in Civil 3D 2025, use **Zoom Extents**, and confirm `$INSUNITS=2` before transferring geometry into another drawing. Check the literal XYZ controls, elevations, closure, arc radii, layers, labels, and `AUDIT` result using the [receiving checklist](../docs/CIVIL3D.md#receiving-checklist).

DXF carries elevated drawing entities and static review LINE/TEXT. It does not carry a TIN, native associative dimensions, Civil 3D grading objects, or LotGrade's live annotation relationships. Re-export after revisions. This synthetic demonstration is not an engineered grading design, and independent file checks do not replace an actual Civil 3D receiving test.
