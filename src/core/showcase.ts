import type {
  DrawingEntity,
  DrawingLayer,
  Point,
  Project,
  ReferenceSource,
  ReviewAnnotation,
} from './types';
import references from './showcase-references.json';

export const SHOWCASE_ID = 'cedar-ridge-lot-07';
const Q = Math.tan(Math.PI / 8);
const X = 5000,
  Y = 10000;
const point = (x: number, y: number, z: number): Point => ({ x: X + x, y: Y + y, z });

/** The sole user-facing sample. All coordinates and sources are synthetic. */
export function createShowcaseProject(): Project {
  const project: Project = {
    schemaVersion: 4,
    id: SHOWCASE_ID,
    name: 'Cedar Ridge · Lot 07',
    description:
      'Comprehensive residential grading study: house, garage, driveway, curved hardscape, contours, survey sources, spot levels, drainage and live review notes. Synthetic demonstration; manually assigned grading, not an engineered surface.',
    units: 'feet',
    createdAt: '2026-12-11T12:00:00.000Z',
    updatedAt: '2026-12-11T12:00:00.000Z',
    entities: [],
    references: structuredClone(references) as ReferenceSource[],
    coordinateContext: {
      horizontal: 'Synthetic local grid; not a georeferenced survey',
      vertical: 'Illustrative BM-01 = 102.00 ft',
    },
    view: { centerX: X + 112, centerY: Y + 102, scale: 2.35 },
    settings: { gridSize: 1, snapToGrid: true, contourInterval: 0.5 },
    drafting: { referenceOpacity: 0.65, labelDensity: 'all', contourMajorEvery: 2 },
    layers: [],
    annotations: [],
  };
  const layers: [string, DrawingLayer['purpose'], number, boolean, boolean][] = [
    ['PROPERTY', 'survey', 6, true, false],
    ['SURVEY-POINTS', 'survey', 8, true, false],
    ['EG-CONTOURS', 'existing', 8, true, true],
    ['STREET', 'existing', 8, true, false],
    ['HOUSE', 'building', 4, false, false],
    ['HOUSE-DETAIL', 'building', 8, false, false],
    ['HARDSCAPE', 'building', 5, false, false],
    ['DRIVEWAY', 'proposed', 5, false, false],
    ['FG-CONTOURS', 'proposed', 3, false, false],
    ['FG-SPOTS', 'proposed', 2, false, false],
    ['DRAINAGE', 'proposed', 1, false, false],
    ['LANDSCAPE', 'proposed', 3, false, false],
    ['CHECK-GRADE', 'checks', 1, false, false],
    ['CHECK-DIMS', 'checks', 5, false, false],
    ['SHEET', 'checks', 7, true, false],
    ['LEGEND', 'checks', 7, true, false],
  ];
  project.layers = layers.map(([name, purpose, color, locked, dimmed]) => ({
    name,
    purpose,
    color,
    locked,
    dimmed,
    visible: true,
    includeInExport: true,
  }));
  // Normalize the imported points to a dedicated shared survey layer.
  project.references![0].entities.forEach((e) => {
    e.layer = 'SURVEY-POINTS';
  });
  const add = (
    id: string,
    kind: DrawingEntity['kind'],
    name: string,
    layer: string,
    coords: number[][],
    z: number,
    closed = false,
    bulges?: number[],
  ) => {
    const e: DrawingEntity = {
      id,
      kind,
      name,
      layer,
      closed,
      points: coords.map(([x, y, level]) => point(x, y, level ?? z)),
      label: { visible: false, offsetX: 0, offsetY: 0, textHeight: 1 },
    };
    if (bulges) e.bulges = bulges;
    project.entities.push(e);
    return e;
  };
  const label = (e: DrawingEntity, x: number, y: number, height = 1.1) => {
    e.label = {
      visible: true,
      offsetX: X + x - e.points[0].x,
      offsetY: Y + y - e.points[0].y,
      textHeight: height,
    };
    return e;
  };
  const line = (
    id: string,
    name: string,
    layer: string,
    coords: number[][],
    z = 102,
    closed = false,
    bulges?: number[],
  ) => add(id, 'polyline', name, layer, coords, z, closed, bulges);
  const rect = (
    id: string,
    name: string,
    layer: string,
    x: number,
    y: number,
    w: number,
    h: number,
    z: number,
    kind: DrawingEntity['kind'] = 'polyline',
  ) =>
    add(
      id,
      kind,
      name,
      layer,
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
      z,
      true,
    );
  const spot = (id: string, name: string, x: number, y: number, z: number, dx = 2, dy = 2) =>
    label(add(id, 'point', name, 'FG-SPOTS', [[x, y]], z), x + dx, y + dy, 0.85);
  const text = (id: string, name: string, x: number, y: number, height = 1.15, layer = 'SHEET') =>
    label(
      line(id, name, layer, [
        [x, y - 1],
        [x + 0.05, y - 1],
      ]),
      x,
      y,
      height,
    );

  // Property: 180 x 220 ft with a true 12 ft radius corner at the street junction.
  label(
    add(
      'property',
      'boundary',
      'LOT 07 / 180 x 220 FT',
      'PROPERTY',
      [
        [12, 0],
        [180, 0],
        [180, 220],
        [0, 220],
        [0, 12],
      ],
      102,
      true,
      [0, 0, 0, 0, Q],
    ),
    48,
    226,
    1.7,
  );
  line(
    'street-south',
    'Cedar Ridge Lane / curb',
    'STREET',
    [
      [-22, 0],
      [198, 0],
    ],
    102.15,
  );
  line(
    'street-far',
    'Opposite curb',
    'STREET',
    [
      [-32, -32],
      [198, -32],
    ],
    101.9,
  );
  for (let x = -12; x < 190; x += 24)
    line(
      `street-dash-${x}`,
      'Road center marking',
      'STREET',
      [
        [x, -16],
        [x + 12, -16],
      ],
      102.4,
    );
  line(
    'street-west',
    'Oak Avenue / curb',
    'STREET',
    [
      [-6, 12],
      [-6, 235],
    ],
    102,
  );
  line(
    'street-west-far',
    'Opposite curb',
    'STREET',
    [
      [-32, -32],
      [-32, 235],
    ],
    102,
  );
  for (let y = 15; y < 225; y += 24)
    line(
      `west-dash-${y}`,
      'Road center marking',
      'STREET',
      [
        [-19, y],
        [-19, y + 12],
      ],
      102,
    );
  text('street-name', 'CEDAR RIDGE LANE', 72, -23, 1.7, 'LEGEND');
  text('west-street-name', 'OAK AVE', -29, 234, 1.15, 'LEGEND');
  line(
    'walk-front-west',
    'Public sidewalk',
    'STREET',
    [
      [12, 5],
      [39 + 5 / 3, 5],
    ],
    102.48,
  );
  line(
    'walk-front-east',
    'Public sidewalk',
    'STREET',
    [
      [71 - 5 / 3, 5],
      [180, 5],
    ],
    102.48,
  );
  line(
    'walk-front-west-2',
    'Public sidewalk',
    'STREET',
    [
      [12, 9],
      [42, 9],
    ],
    102.75,
  );
  line(
    'walk-front-east-2',
    'Public sidewalk',
    'STREET',
    [
      [68, 9],
      [180, 9],
    ],
    102.75,
  );

  // The building footprint is one actual L-shaped closed feature.
  label(
    add(
      'residence',
      'building',
      'RESIDENCE',
      'HOUSE',
      [
        [68, 82],
        [112, 82],
        [112, 100],
        [130, 100],
        [130, 144],
        [68, 144],
      ],
      106.75,
      true,
    ),
    80,
    134,
    2.0,
  );
  label(rect('garage', 'GARAGE', 'HOUSE', 40, 62, 28, 37, 106.25, 'building'), 44, 89, 1.5);
  label(rect('porch', 'COVERED ENTRY', 'HARDSCAPE', 85, 74, 22, 8, 106.5), 86, 78, 0.9);
  for (let i = 0; i < 3; i++)
    rect(
      `entry-step-${i}`,
      'Entry tread',
      'HARDSCAPE',
      89,
      69 + i * 1.6,
      14,
      1.6,
      106.125 + i * 0.125,
    );
  label(rect('deck', 'REAR DECK', 'HARDSCAPE', 82, 144, 37, 11, 106.5), 88, 149, 1.25);
  label(
    line(
      'patio',
      'CURVED TERRACE',
      'HARDSCAPE',
      [
        [80, 155],
        [124, 155],
        [124, 163],
        [80, 163],
      ],
      106.25,
      true,
      [0, 0, 1, 0],
    ),
    87,
    168,
    1.3,
  );
  for (let i = 0; i < 5; i++)
    line(
      `deck-plank-${i}`,
      'Deck boards',
      'HOUSE-DETAIL',
      [
        [82, 145.5 + i * 1.8],
        [119, 145.5 + i * 1.8],
      ],
      106.5,
    );
  // Windows, entrance door and restrained interior partitions make the home legible.
  for (const [i, x, y, horizontal] of [
    [0, 75, 82, 1],
    [1, 101, 82, 1],
    [2, 130, 108, 0],
    [3, 130, 128, 0],
    [4, 75, 144, 1],
    [5, 109, 144, 1],
    [6, 68, 105, 0],
    [7, 68, 125, 0],
  ]) {
    line(
      `window-${i}`,
      'Window',
      'HOUSE-DETAIL',
      horizontal
        ? [
            [x, y],
            [x + 7, y],
          ]
        : [
            [x, y],
            [x, y + 7],
          ],
      106.75,
    );
  }
  line(
    'partition-a',
    'Interior partition',
    'HOUSE-DETAIL',
    [
      [68, 118],
      [104, 118],
      [104, 144],
    ],
    106.75,
  );
  line(
    'partition-b',
    'Interior partition',
    'HOUSE-DETAIL',
    [
      [104, 110],
      [130, 110],
    ],
    106.75,
  );
  line(
    'partition-c',
    'Interior partition',
    'HOUSE-DETAIL',
    [
      [90, 82],
      [90, 105],
    ],
    106.75,
  );
  line(
    'entry-door',
    'Entry door swing',
    'HOUSE-DETAIL',
    [
      [93, 82],
      [97, 86],
    ],
    106.75,
    false,
    [Q, 0],
  );
  for (let i = 0; i < 2; i++)
    line(
      `garage-door-${i}`,
      'Garage door',
      'HOUSE-DETAIL',
      [
        [42 + i * 13, 63],
        [52 + i * 13, 63],
      ],
      106.25,
    );

  const drivewayZ = (y: number) => 102.15 + ((106.25 - 102.15) * y) / 62;
  const driveYs = [0, 12, 32, 48, 62];
  line(
    'drive-west',
    'Driveway west edge',
    'DRIVEWAY',
    driveYs.map((y) => [y < 12 ? 39 + y / 3 : 43, y, drivewayZ(y)]),
  );
  line(
    'drive-east',
    'Driveway east edge',
    'DRIVEWAY',
    driveYs.map((y) => [y < 12 ? 71 - y / 3 : 67, y, drivewayZ(y)]),
  );
  const driveCenter = line('drive-center', 'Driveway profile control', 'DRIVEWAY', [
    [55, 0, 102.15],
    [55, 32, drivewayZ(32)],
    [55, 62, 106.25],
  ]);
  for (let y = 12; y < 60; y += 12)
    line(
      `drive-joint-${y}`,
      'Pavement joint',
      'HOUSE-DETAIL',
      [
        [43, y],
        [67, y],
      ],
      drivewayZ(y),
    );
  // Curved level landing and a separate varying-Z approach retain the planar arc rule.
  label(
    line(
      'entry-landing',
      'ENTRY LANDING',
      'HARDSCAPE',
      [
        [89, 66],
        [103, 66],
        [103, 69],
        [89, 69],
      ],
      106.125,
      true,
    ),
    107,
    67,
    0.8,
  );
  line(
    'front-walk-west',
    'Front walk',
    'HARDSCAPE',
    [5, 30, 50, 66].map((y) => [91, y, 102.15 + (3.975 * y) / 66]),
  );
  line(
    'front-walk-east',
    'Front walk',
    'HARDSCAPE',
    [5, 30, 50, 66].map((y) => [96, y, 102.15 + (3.975 * y) / 66]),
  );
  line(
    'garden-walk',
    'Curved garden walk',
    'HARDSCAPE',
    [
      [130, 115],
      [137, 122],
      [137, 145],
      [130, 152],
    ],
    105.9,
    false,
    [Q, 0, Q, 0],
  );

  // Ordered, noncrossing rounded contours; front gaps match driveway edge XY and Z.
  for (let i = 0; i < 8; i++) {
    const z = 106 - i * 0.5,
      ymin = ((z - 102.15) * 62) / 4.1,
      xmin = 34 - i * 2.5,
      xmax = 138 + i * 3.5,
      ymax = 190 + i * 2.2,
      r = 8 + i * 0.7;
    const left = ymin < 12 ? 39 + ymin / 3 : 43,
      right = ymin < 12 ? 71 - ymin / 3 : 67;
    const walkY = ((z - 102.15) * 66) / 3.975;
    const front = add(
      `contour-front-${i}`,
      'contour',
      `FG ${z.toFixed(2)}`,
      'FG-CONTOURS',
      [
        [right, ymin],
        [80, (ymin + walkY) / 2],
        [91, walkY],
      ],
      z,
    );
    if (i % 2 === 0) label(front, 78, ymin - 1, 0.85);
    label(
      add(
        `contour-${i}`,
        'contour',
        `FG ${z.toFixed(2)}`,
        'FG-CONTOURS',
        [
          [96, walkY],
          [112, ymin],
          [xmax - r, ymin],
          [xmax, ymin + r],
          [xmax, ymax - r],
          [xmax - r, ymax],
          [xmin + r, ymax],
          [xmin, ymax - r],
          [xmin, ymin + r],
          [xmin + r, ymin],
          [left, ymin],
        ],
        z,
        false,
        [0, 0, Q, 0, Q, 0, Q, 0, Q, 0, 0],
      ),
      xmax + 1.3,
      76 + i * 9.0,
      0.9,
    );
  }

  // Straight 3D drainage controls, an outlet, and a basin with exact circular arcs.
  const westDrain = line('west-swale', 'West yard swale', 'DRAINAGE', [
    [21, 195, 103.9],
    [21, 150, 103.45],
    [21, 90, 102.85],
    [21, 20, 102.15],
    [21, 7, 102.02],
  ]);
  const eastDrain = line('east-swale', 'East yard swale', 'DRAINAGE', [
    [177, 199, 103.7],
    [177, 145, 103.16],
    [177, 75, 102.46],
    [176, 8, 102.0],
  ]);
  label(
    line(
      'rain-garden',
      'RAIN GARDEN',
      'LANDSCAPE',
      [
        [164, 172],
        [169, 167],
        [174, 172],
        [169, 177],
      ],
      103.5,
      true,
      [Q, Q, Q, Q],
    ),
    150,
    184,
    1.0,
  );
  line(
    'rain-garden-low-ring',
    'Basin bottom',
    'LANDSCAPE',
    [
      [166, 172],
      [169, 169],
      [172, 172],
      [169, 175],
    ],
    103.0,
    true,
    [Q, Q, Q, Q],
  );
  line('basin-outlet', 'Basin overflow', 'DRAINAGE', [
    [174, 172, 103.5],
    [177, 165, 103.36],
    [177, 145, 103.16],
  ]);
  // Distinct canopy symbols are intentionally unobtrusive and individually editable.
  for (const [i, x, y, r] of [
    [1, 28, 174, 5],
    [2, 30, 124, 4],
    [3, 152, 70, 5],
    [4, 148, 35, 4],
    [5, 48, 202, 5],
    [6, 130, 206, 4],
  ]) {
    line(
      `tree-${i}`,
      `Tree T${i}`,
      'LANDSCAPE',
      [
        [x - r, y],
        [x, y - r],
        [x + r, y],
        [x, y + r],
      ],
      104,
      true,
      [Q, Q, Q, Q],
    );
    line(
      `tree-cross-x-${i}`,
      'Tree trunk',
      'LANDSCAPE',
      [
        [x - 1, y],
        [x + 1, y],
      ],
      104,
    );
    line(
      `tree-cross-y-${i}`,
      'Tree trunk',
      'LANDSCAPE',
      [
        [x, y - 1],
        [x, y + 1],
      ],
      104,
    );
  }
  // Exact spot elevations, deliberately placed and named without duplicate numbers.
  spot('ffe', 'FFE', 96, 126, 106.75, -7, -4);
  spot('garage-slab', 'SLAB', 54, 80, 106.25, -9, -3);
  spot('threshold', 'TH', 96, 82, 106.5, 2, 4);
  spot('drive-tie', 'TIE', 55, 0, 102.15, -2, -9);
  spot('drive-mid', 'CL', 55, ((104.25 - 102.15) * 62) / 4.1, 104.25, -11, 2);
  spot('pad-ne', 'FG', 134, 146, 106.0, 3, 1);
  spot('pad-nw', 'FG', 63, 146, 106.0, -14, 1);
  spot('pad-se', 'FG', 114, 79, 106.0, 1, -4);
  spot('pad-sw', 'FG', 37, 61, 106.0, -14, 0);
  spot('patio-level', 'PATIO', 102, 179, 106.25, -11, 1);
  spot('basin-low', 'LOW', 169, 172, 103, -10, -3);
  spot('basin-rim', 'RIM', 174, 172, 103.5, 3, 1);
  spot('west-low', 'INV', 21, 7, 102.02, -13, -1);
  spot('east-outlet', 'OUT', 176, 8, 102.0, 5, 1);
  spot('west-rear', 'INV', 21, 195, 103.9, -14, 2);
  spot('east-rear', 'INV', 177, 199, 103.7, 3, 3);

  const note = (
    id: string,
    kind: ReviewAnnotation['kind'],
    entity: DrawingEntity,
    a: number,
    b: number,
    dx: number,
    dy: number,
    height = 0.85,
  ) => {
    project.annotations!.push({
      id,
      kind,
      layer: kind === 'dimension' ? 'CHECK-DIMS' : 'CHECK-GRADE',
      a: {
        entityId: entity.id,
        kind: 'vertex',
        index: a,
        topology: `legacy-${entity.points.length}-${entity.closed ? 1 : 0}`,
      },
      b: {
        entityId: entity.id,
        kind: 'vertex',
        index: b,
        topology: `legacy-${entity.points.length}-${entity.closed ? 1 : 0}`,
      },
      offsetX: dx,
      offsetY: dy,
      textHeight: height,
      includeInExport: true,
    });
  };
  note('drive-grade', 'grade', driveCenter, 0, 2, 24, -39);
  note('west-grade', 'grade', westDrain, 1, 2, -48, -8);
  note('east-grade', 'grade', eastDrain, 1, 2, -16, -63);
  const property = project.entities.find((e) => e.id === 'property')!;
  note('lot-depth', 'dimension', property, 2, 1, 11, 22, 0.95);
  note('lot-rear-width', 'dimension', property, 3, 2, 0, 12, 0.95);
  const home = project.entities.find((e) => e.id === 'residence')!;
  note('home-depth', 'dimension', home, 0, 5, -37, 47, 0.85);
  const garage = project.entities.find((e) => e.id === 'garage')!;
  note('garage-width', 'dimension', garage, 0, 1, 0, -4, 0.8);

  // A restrained CAD-style title/legend panel built with the app's native entities.
  line(
    'sheet-frame',
    'Drawing frame',
    'SHEET',
    [
      [-43, -43],
      [281, -43],
      [281, 256],
      [-43, 256],
    ],
    102,
    true,
  );
  text('title', 'CEDAR RIDGE / LOT 07', -30, 245, 3.4);
  text('subtitle', 'RESIDENTIAL GRADING STUDY', -30, 237, 1.7);
  text('sheet-number', 'G-101', 240, 245, 3.4);
  text('sheet-meta', 'FEET | LOCAL GRID | 11 DEC 2026', -30, -39, 1.1);
  text('legend-title', 'DRAWING KEY', 202, 215, 1.9, 'LEGEND');
  for (const [i, name, layer] of [
    [0, 'Property / survey', 'PROPERTY'],
    [1, 'Existing ground', 'EG-CONTOURS'],
    [2, 'House / structures', 'HOUSE'],
    [3, 'Paving / walks', 'DRIVEWAY'],
    [4, 'Proposed contours', 'FG-CONTOURS'],
    [5, 'Drainage controls', 'DRAINAGE'],
    [6, 'Spot elevations', 'FG-SPOTS'],
  ] as const) {
    label(
      line(
        `legend-${i}`,
        name,
        layer,
        [
          [202, 201 - i * 10],
          [212, 201 - i * 10],
        ],
        102,
      ),
      217,
      200 - i * 10,
      1.05,
    );
  }
  const notes = [
    'DESIGN CONTROLS',
    'FFE 106.75 / SLAB 106.25',
    'BM-01 = 102.00 FT',
    'CONTOURS EVERY 0.50 FT',
    'MAJOR EVERY 1.00 FT',
    'Drive grades use XY run',
    'Survey sources are locked',
    'Notes update with controls',
    'SYNTHETIC STUDY',
    'Manual grading linework',
    'No computed terrain',
    'Civil 3D receiving pending',
  ];
  notes.forEach((name, i) =>
    text(`note-${i}`, name, 202, 119 - i * 8, i === 0 ? 1.5 : 0.95, 'LEGEND'),
  );
  return project;
}
