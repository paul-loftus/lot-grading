"""Independently inspect the public Cedar Ridge drawing with ezdxf.

Run with the development Python environment. Contour clearance uses sampled CAD
arcs at no more than 0.5 degree intervals, not LotGrade's geometry helpers. This
is a drawing-quality check, not terrain, drainage, or engineering approval.
"""
from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
import math
import re
from pathlib import Path

import ezdxf
from ezdxf.lldxf.encoding import decode_dxf_unicode

ROOT = Path(__file__).resolve().parent.parent
STEM = ROOT / "examples/Cedar-Ridge-Lot-07/Cedar-Ridge-Lot-07"
EPS = 1e-7


def near(actual, expected, context):
    assert math.isclose(float(actual), float(expected), rel_tol=0, abs_tol=1e-9), (
        context, actual, expected
    )


def xyz(point):
    return tuple(point[k] for k in ("x", "y", "z"))


def same_point(actual, expected, context):
    for a, b in zip(actual, expected, strict=True):
        near(a, b, context)


def number(value):
    return str(int(value)) if float(value).is_integer() else str(value)


def rounded(value):
    return f"{value:.4f}".rstrip("0").rstrip(".") if value else "0"


def source_geometry(cad, source):
    identity = source["id"]
    assert decode_dxf_unicode(cad.dxf.layer).casefold() == source["layer"].casefold(), identity
    points = source["points"]
    if source["kind"] == "point":
        assert cad.dxftype() == "POINT", identity
        same_point(cad.dxf.location, xyz(points[0]), identity)
    elif all(p["z"] == points[0]["z"] for p in points):
        assert cad.dxftype() == "LWPOLYLINE", identity
        assert bool(cad.closed) == source["closed"], identity
        actual = list(cad.vertices_in_wcs())
        assert len(actual) == len(points), identity
        for a, b in zip(actual, points, strict=True):
            same_point(a, xyz(b), identity)
        bulges = source.get("bulges", [0] * len(points))
        assert [p[0] for p in cad.get_points("b")] == bulges, identity
    else:
        assert cad.dxftype() == "POLYLINE" and cad.is_3d_polyline, identity
        assert bool(cad.is_closed) == source["closed"], identity
        assert not any(source.get("bulges", [])), identity
        actual = list(cad.points())
        assert len(actual) == len(points), identity
        for a, b in zip(actual, points, strict=True):
            same_point(a, xyz(b), identity)


def verify_embedded_source(source):
    raw = base64.b64decode(source["contentBase64"], validate=True)
    assert hashlib.sha256(raw).hexdigest() == source["sha256"], source["fileName"]
    assert source["units"] == "feet" and source["alignment"]["confirmed"] is True
    assert source["alignment"]["objectId"] in {e["id"] for e in source["entities"]}
    if source["format"] == "points":
        fmt = source["pointFormat"]
        rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig")), delimiter=fmt["delimiter"]))
        if fmt["header"]:
            rows = rows[1:]
        assert len(rows) == len(source["entities"])
        columns = fmt["columns"]
        for row, entity, record in zip(rows, source["entities"], source["records"], strict=True):
            same_point(xyz(entity["points"][0]), tuple(float(row[columns[k]]) for k in ("x", "y", "z")), entity["id"])
            assert record["entityId"] == entity["id"]
            assert record["pointNumber"] == row[columns["pointNumber"]]
            assert record["description"] == row[columns["description"]]
    else:
        # Normalize newlines for a text stream as readfile() would; hash the raw
        # original bytes above so CRLF preservation is checked independently.
        original = ezdxf.read(io.StringIO(raw.decode("utf-8").replace("\r\n", "\n")))
        audit = original.audit()
        assert not audit.errors and not audit.fixes, source["fileName"]
        assert original.header["$INSUNITS"] == 2
        assert len(original.modelspace()) == len(source["entities"])
        for entity, record in zip(source["entities"], source["records"], strict=True):
            handle = re.search(r"handle (\S+)$", record["record"])
            assert handle, record
            source_geometry(original.entitydb[handle[1]], entity)


def sample_path(cad, source):
    result = []
    for index, segment in enumerate(cad.virtual_entities()):
        if segment.dxftype() == "LINE":
            points = [(segment.dxf.start.x, segment.dxf.start.y), (segment.dxf.end.x, segment.dxf.end.y)]
        else:
            assert segment.dxftype() == "ARC", source["id"]
            angle = math.radians(segment.dxf.start_angle)
            sweep = math.radians((segment.dxf.end_angle - segment.dxf.start_angle) % 360)
            steps = max(1, math.ceil(math.degrees(sweep) / 0.5))
            center, radius = segment.dxf.center, segment.dxf.radius
            points = [(center.x + radius * math.cos(angle + sweep * i / steps), center.y + radius * math.sin(angle + sweep * i / steps)) for i in range(steps + 1)]
            start = source["points"][index]
            if math.hypot(points[0][0] - start["x"], points[0][1] - start["y"]) > EPS:
                points.reverse()
            same_point(points[0], (start["x"], start["y"]), source["id"] + " arc start")
        if result:
            same_point(result[-1], points[0], source["id"] + " path continuity")
        result.extend(points if not result else points[1:])
    return result


def segments(path):
    return list(zip(path, path[1:]))


def cross(a, b, c):
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def on_segment(a, b, p):
    return abs(cross(a, b, p)) <= EPS * max(1, math.dist(a, b)) and all(min(a[i], b[i]) - EPS <= p[i] <= max(a[i], b[i]) + EPS for i in (0, 1))


def intersects(a, b, c, d):
    if any(max(a[i], b[i]) < min(c[i], d[i]) - EPS or max(c[i], d[i]) < min(a[i], b[i]) - EPS for i in (0, 1)):
        return False
    first, second, third, fourth = cross(a, b, c), cross(a, b, d), cross(c, d, a), cross(c, d, b)
    if first * second < 0 and third * fourth < 0:
        return True
    return on_segment(a, b, c) or on_segment(a, b, d) or on_segment(c, d, a) or on_segment(c, d, b)


def inside(point, polygon):
    x, y = point
    result = False
    for a, b in segments(polygon):
        if on_segment(a, b, point):
            return True
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            result = not result
    return result


def verify_contour_clearance(contours, buildings, cad_by_id):
    paths = {e["id"]: sample_path(cad_by_id[e["id"]], e) for e in contours + buildings}
    for index, contour in enumerate(contours):
        identity = contour["id"]
        path = paths[identity]
        edges = segments(path)
        for i, (a, b) in enumerate(edges):
            for c, d in edges[i + 2:]:
                assert not intersects(a, b, c, d), f"Contour self-intersection: {identity}"
        for other in contours[index + 1:]:
            for a, b in edges:
                for c, d in segments(paths[other["id"]]):
                    assert not intersects(a, b, c, d), f"Contours intersect: {identity}, {other['id']}"
        for building in buildings:
            polygon = paths[building["id"]]
            assert not any(inside(p, polygon) for p in path), f"Contour enters building: {identity}, {building['id']}"
            for a, b in edges:
                for c, d in segments(polygon):
                    assert not intersects(a, b, c, d), f"Contour crosses building: {identity}, {building['id']}"


def main():
    project = json.loads(STEM.with_suffix(".lotgrade").read_text())
    assert project["id"] == "cedar-ridge-lot-07" and project["schemaVersion"] == 4
    assert project["units"] == "feet"
    filename = STEM.with_suffix(".dxf")
    assert filename.read_bytes().isascii()
    doc = ezdxf.readfile(filename)
    audit = doc.audit()
    assert not audit.errors and not audit.fixes, (audit.errors, audit.fixes)
    assert doc.dxfversion == "AC1027" and doc.header["$INSUNITS"] == 2
    assert doc.header["$MEASUREMENT"] == 0
    same_point(doc.header["$INSBASE"], (0, 0, 0), "insertion base")
    layers = {layer["name"].casefold(): layer for layer in project["layers"]}
    for layer in project["layers"]:
        if layer["includeInExport"]:
            cad_layer = doc.layers.get(layer["name"])
            assert cad_layer.dxf.color == layer["color"] > 0, layer["name"]
            assert cad_layer.is_locked() == layer["locked"], layer["name"]
    source_entities = list(project["entities"])
    for reference in project["references"]:
        verify_embedded_source(reference)
        if reference["includeInExport"]:
            source_entities.extend(reference["entities"])
    source_entities = [e for e in source_entities if layers[e["layer"].casefold()]["includeInExport"]]
    by_source = {e["id"]: e for e in source_entities}
    by_cad = {}
    for cad in doc.modelspace():
        data = cad.get_xdata("LOTGRADE")
        assert len(data) == 1 and data[0].code == 1000
        assert data[0].value not in by_cad, f"Duplicate CAD identity: {data[0].value}"
        by_cad[data[0].value] = cad
    expected_ids = set(by_source)
    for source in source_entities:
        identity = source["id"]
        assert identity in by_cad, f"Missing object: {identity}"
        source_geometry(by_cad[identity], source)
        layout = source.get("label")
        label_included = layout["visible"] if layout else source["kind"] == "point"
        if not label_included:
            continue
        label_id = identity + ":label"
        expected_ids.add(label_id)
        text = by_cad[label_id]
        assert text.dxftype() == "TEXT"
        position = source["points"][0]
        assert layout is not None, "The showcase should explicitly place every delivered label"
        same_point(text.dxf.insert, (position["x"] + layout["offsetX"], position["y"] + layout["offsetY"], position["z"]), label_id)
        near(text.dxf.height, layout["textHeight"], label_id)
        expected = number(position["z"]) if source["kind"] == "contour" else source["name"]
        if source["kind"] == "point":
            expected = f"{source['name']} {number(position['z'])}" if source["name"] else number(position["z"])
        assert decode_dxf_unicode(text.dxf.text) == expected, label_id
    for identity, expected in [("ffe", (5096, 10126, 106.75)), ("garage-slab", (5054, 10080, 106.25)), ("drive-tie", (5055, 10000, 102.15))]:
        same_point(by_cad[identity].dxf.location, expected, "literal " + identity)
    driveway = list(by_cad["drive-center"].points())
    same_point(driveway[0], (5055, 10000, 102.15), "literal driveway street control")
    same_point(driveway[-1], (5055, 10062, 106.25), "literal driveway garage control")
    for annotation in project["annotations"]:
        if not annotation["includeInExport"] or not layers[annotation["layer"].casefold()]["includeInExport"]:
            continue
        controls = []
        for control in (annotation["a"], annotation["b"]):
            source = by_source[control["entityId"]]
            assert control["kind"] == "vertex", "Review added non-vertex annotation controls before extending this fixture"
            assert control["topology"] == source.get("topologyId", f"legacy-{len(source['points'])}-{int(source['closed'])}")
            controls.append(source["points"][control["index"]])
        a, b = controls
        run = math.hypot(b["x"] - a["x"], b["y"] - a["y"])
        rise = b["z"] - a["z"]
        assert run > 0, annotation["id"]
        label_id = annotation["id"] + ":label"
        expected_ids.add(label_id)
        text = by_cad[label_id]
        assert text.dxftype() == "TEXT"
        assert text.dxf.layer == annotation["layer"]
        same_point(text.dxf.insert, ((a["x"] + b["x"]) / 2 + annotation["offsetX"], (a["y"] + b["y"]) / 2 + annotation["offsetY"], a["z"]), label_id)
        near(text.dxf.height, annotation["textHeight"], label_id)
        if annotation["kind"] == "dimension":
            expected = f"{rounded(run)} ft (XY)"
            count = 5
        else:
            percent = rise * 100 / run
            expected = f"A->B {'+' if percent > 0 else ''}{rounded(percent)}%"
            count = 3 if rise else 0
        assert text.dxf.text == expected, (label_id, text.dxf.text, expected)
        lines = []
        for index in range(count):
            identity = f"{annotation['id']}:line:{index}"
            expected_ids.add(identity)
            line = by_cad[identity]
            assert line.dxftype() == "LINE" and line.dxf.layer == annotation["layer"]
            near(line.dxf.start.z, a["z"], identity)
            near(line.dxf.end.z, a["z"], identity)
            lines.append(line)
        if annotation["kind"] == "dimension":
            baseline = lines[1]
            near(math.dist(baseline.dxf.start, baseline.dxf.end), run, annotation["id"])
            near((baseline.dxf.end.x - baseline.dxf.start.x) * (b["y"] - a["y"]) - (baseline.dxf.end.y - baseline.dxf.start.y) * (b["x"] - a["x"]), 0, annotation["id"] + " parallel baseline")
        elif lines:
            shaft = lines[0]
            downhill = ((b["x"] - a["x"]), (b["y"] - a["y"])) if rise < 0 else ((a["x"] - b["x"]), (a["y"] - b["y"]))
            assert (shaft.dxf.end.x - shaft.dxf.start.x) * downhill[0] + (shaft.dxf.end.y - shaft.dxf.start.y) * downhill[1] > 0, annotation["id"] + " arrow points uphill"
            near(math.dist(shaft.dxf.start, shaft.dxf.end), run * 0.4, annotation["id"] + " arrow length")
            for head in lines[1:]:
                same_point(head.dxf.start, shaft.dxf.end, annotation["id"] + " arrowhead")
    assert set(by_cad) == expected_ids, ("Unexpected/missing CAD objects", set(by_cad) ^ expected_ids)
    contours = [e for e in project["entities"] if e["kind"] == "contour"]
    buildings = [e for e in project["entities"] if e["kind"] == "building"]
    assert len(contours) >= 16 and len(buildings) >= 2
    verify_contour_clearance(contours, buildings, by_cad)
    arcs = sum(sum(b != 0 for b in e.get("bulges", [])) for e in source_entities)
    print(f"PASS Cedar Ridge showcase: {len(project['entities'])} proposed + {len(source_entities) - len(project['entities'])} reference objects, {len(project['annotations'])} live notes, {arcs} exact arc segments, literal XYZ, placed labels, annotation values/directions, embedded source hashes, layer flags/colors and zero reader repairs")
    print(f"PASS contour clearance: {len(contours)} constant-Z contour fragments do not self-intersect, intersect each other, or enter {len(buildings)} building footprints (independent CAD arcs sampled at <=0.5 degree intervals).")
    print("Actual Civil 3D 2025 receiving and engineered terrain/drainage validation remain separate checks.")


if __name__ == "__main__":
    main()
