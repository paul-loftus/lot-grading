"""Independent layer flags, literal source geometry, label layout and review measurements."""
import base64
import hashlib
import json
import math
from pathlib import Path

import ezdxf
from ezdxf.lldxf.encoding import decode_dxf_unicode

root = Path(__file__).resolve().parent.parent / 'tests/.generated'
source_bytes = b'1,2000000.25,5000060.75,99.125,Survey road\n2,2000100.25,5000060.75,101.125,Survey threshold\n'

def near(a, b):
    assert math.isclose(a, b, rel_tol=0, abs_tol=1e-9), (a, b)

def point(a, b):
    for actual, expected in zip(a, b, strict=True):
        near(actual, expected)

for units, code, symbol in [('meters', 6, 'm'), ('feet', 2, 'ft'), ('us-survey-feet', 21, 'ftUS')]:
    project = json.loads((root / f'layer-review-{units}.lotgrade').read_text())
    filename = root / f'layer-review-{units}.dxf'
    assert filename.read_bytes().isascii()
    doc = ezdxf.readfile(filename)
    audit = doc.audit()
    assert not audit.errors and not audit.fixes
    assert doc.dxfversion == 'AC1027' and doc.header['$INSUNITS'] == code
    assert project['schemaVersion'] == 4
    assert project['drafting']['labelDensity'] == 'none'
    assert base64.b64decode(project['references'][0]['contentBase64']) == source_bytes
    assert project['references'][0]['sha256'] == hashlib.sha256(source_bytes).hexdigest()
    for name, color, locked in [('FG', 5, True), ('CONTOURS', 3, False), ('SURVEY-POINTS', 8, True), ('EMPTY-CHECKS', 6, False)]:
        layer = doc.layers.get(name)
        assert layer.dxf.color == color > 0, 'Hidden plan layers must still open on in CAD'
        assert layer.is_locked() == locked
    assert not doc.layers.has_entry('OMIT')
    model = doc.modelspace()
    assert len(model) == 20
    assert len(model.query('POLYLINE')) == 1
    assert len(model.query('LWPOLYLINE')) == 2
    assert len(model.query('POINT')) == 3
    assert len(model.query('LINE')) == 8
    assert len(model.query('TEXT')) == 6
    by_id = {}
    for entity in model:
        identity = entity.get_xdata('LOTGRADE')[0].value
        assert identity not in by_id
        by_id[identity] = entity
    assert 'excluded' not in by_id
    line = by_id['driveway']
    assert line.dxftype() == 'POLYLINE' and line.is_3d_polyline
    for actual, expected in zip(line.points(), [(2000000.25, 5000000.75, 100), (2000100.25, 5000000.75, 102)], strict=True):
        point(actual, expected)
    for identity, y, z, weight in [('major', 5000020.75, 100, 35), ('minor', 5000030.75, 101, 18)]:
        item = by_id[identity]
        assert item.dxf.lineweight == weight
        for actual, expected in zip(item.vertices_in_wcs(), [(2000000.25, y, z), (2000100.25, y, z)], strict=True):
            point(actual, expected)
    point(by_id['spot'].dxf.location, (2000010.25, 5000040.75, 100.375))
    point(by_id['spot:label'].dxf.insert, (2000022.75, 5000037.0, 100.375))
    near(by_id['spot:label'].dxf.height, 1.25)
    assert decode_dxf_unicode(by_id['spot:label'].dxf.text) == 'Benchmark 100.375'
    point(by_id['major:label'].dxf.insert, (2000010.25, 5000025.75, 100))
    assert by_id['major:label'].dxf.text == '100'
    references = sorted((e for e in model.query('POINT') if e.dxf.layer == 'SURVEY-POINTS'), key=lambda e: e.dxf.location.x)
    for item, expected in zip(references, [(2000000.25, 5000060.75, 99.125), (2000100.25, 5000060.75, 101.125)], strict=True):
        point(item.dxf.location, expected)
    grade = by_id['grade-note:label']
    dimension = by_id['dimension-note:label']
    assert grade.dxf.text == 'A->B +2%'
    assert dimension.dxf.text == f'100 {symbol} (XY)'
    point(grade.dxf.insert, (2000050.25, 5000008.75, 100))
    point(dimension.dxf.insert, (2000060.75, 4999994.75, 100))
    near(grade.dxf.height, 0.25 if units == 'meters' else 0.8)
    # The drawn arrow points from the higher B toward A; its plane does not change source Z.
    arrow = by_id['grade-note:line:0']
    point(arrow.dxf.start, (2000070.25, 5000000.75, 100))
    point(arrow.dxf.end, (2000030.25, 5000000.75, 100))
    baseline = by_id['dimension-note:line:1']
    point(baseline.dxf.start, (2000000.25, 4999994.75, 100))
    point(baseline.dxf.end, (2000100.25, 4999994.75, 100))
    assert doc.header['$EXTMAX'][0] < 900000000
    assert doc.header['$EXTMIN'][1] <= 4999994.75
    print(f'PASS layered review {units}: independent XYZ, flags/colors, scope, labels, dimensions, grade arrow and zero reader repairs')
