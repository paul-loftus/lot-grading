"""Independent literal XYZ and analytic circle controls for actual editor operations."""
import json
import math
from pathlib import Path

import ezdxf

root = Path(__file__).resolve().parent.parent / 'tests/.generated'
project = json.loads((root / 'edited-geometry.lotgrade').read_text())
doc = ezdxf.readfile(root / 'edited-geometry.dxf')
audit = doc.audit()
assert not audit.errors and not audit.fixes
assert doc.header['$INSUNITS'] == 2 and doc.dxfversion == 'AC1027'
assert len(doc.modelspace()) == 4
by_id = {entity.get_xdata('LOTGRADE')[0].value: entity for entity in doc.modelspace()}
assert len(by_id) == 4

def near(a, b):
    assert math.isclose(a, b, rel_tol=0, abs_tol=1e-9), (a, b)

def point(actual, expected):
    for a, b in zip(actual, expected, strict=True):
        near(a, b)

for source in project['entities']:
    entity = by_id[source['id']]
    copied = source['name'].endswith(' copy')
    offset = 200 if copied else 0
    curved = source['name'].startswith('Curve')
    if curved:
        expected = [(1999990.25 + offset, 5000000.75, 100), (2000000.25 + offset, 5000010.75, 100), (2000010.25 + offset, 5000000.75, 100)]
        assert entity.dxftype() == 'LWPOLYLINE' and not entity.closed
        assert entity.dxf.layer == 'CURVE'
        actual = list(entity.vertices_in_wcs())
        bulges = [value[0] for value in entity.get_points('b')]
        point(bulges, [-math.tan(math.pi / 8), -math.tan(math.pi / 8), 0])
        arcs = list(entity.virtual_entities())
        assert len(arcs) == 2
        for arc in arcs:
            assert arc.dxftype() == 'ARC'
            point(arc.dxf.center, (2000000.25 + offset, 5000000.75, 100))
            near(arc.dxf.radius, 10)
            near((arc.dxf.end_angle - arc.dxf.start_angle) % 360, 90)
    else:
        expected = [(2000000.25 + offset, 5000020.75, 100), (2000050.25 + offset, 5000030.75, 101), (2000150.25 + offset, 5000020.75, 101)]
        assert entity.dxftype() == 'POLYLINE' and entity.is_3d_polyline and not entity.is_closed
        assert entity.dxf.layer == 'FG'
        actual = list(entity.points())
    assert len(actual) == len(expected) == len(source['points'])
    for written, saved, wanted in zip(actual, source['points'], expected, strict=True):
        point(written, wanted)
        point([saved[axis] for axis in ('x', 'y', 'z')], wanted)
print('PASS geometry editing: exact split circles, grip Z, removed vertex, group move/copy, unique identities and zero reader repairs')
