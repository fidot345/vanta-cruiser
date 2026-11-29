import { ExtrudeGeometry, Group, Matrix4, Path, Shape, Vector2, type BufferGeometry } from 'three';
import {
  BIKE_DETAIL,
  TYRES,
  WHEEL_DIMENSIONS,
  type Pair,
  type TyreSpec,
} from '../../config/bike.ts';
import {
  at,
  degToRad,
  extrude,
  filletProfile,
  instanced,
  merge,
  mesh,
  revolve,
  roundedRect,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { tyreSection } from '../tyre.ts';

interface WheelGeometries {
  tyre: BufferGeometry;
  body: BufferGeometry;
  rings: BufferGeometry;
  insert: BufferGeometry;
}

const segments = BIKE_DETAIL.wheelSegments;

/** Low-profile tyre; v runs bead to bead by arc length so the tread map is not stretched. */
function tyreGeometry(spec: TyreSpec): BufferGeometry {
  const section = tyreSection(spec);
  const geometry = revolve(section.points, 'z', { segments });
  const uv = geometry.getAttribute('uv');
  const count = section.points.length;
  for (let i = 0; i <= segments; i += 1) {
    for (let j = 0; j < count; j += 1) {
      uv.setY(i * count + j, at(section.fractions, j));
    }
  }
  uv.needsUpdate = true;
  return geometry;
}

/** Wheel body: left face (mirrored), rim barrel inside the tyre, right face. */
function bodyGeometry(): BufferGeometry {
  const right = filletProfile(WHEEL_DIMENSIONS.bodyProfile, WHEEL_DIMENSIONS.bodyFillets, 2);
  const left = [...right].reverse().map((p) => new Vector2(p.x, -p.y));
  return revolve([...left, ...right], 'z', { segments: BIKE_DETAIL.wheelBodySegments });
}

/** The three concentric rings of the slotted band on both faces, one draw. */
function ringsGeometry(): BufferGeometry {
  const { rings, ringDepth, ringFillet } = WHEEL_DIMENSIONS;
  /* Closed section; only the two outer corners (the visible top edges) are rounded. */
  const loop = (inner: number, outer: number, from: number, to: number, face: 1 | -1): Pair[] =>
    face > 0
      ? [
          [inner, from],
          [outer, from],
          [outer, to],
          [inner, to],
          [inner, from],
        ]
      : [
          [inner, to],
          [inner, from],
          [outer, from],
          [outer, to],
          [inner, to],
        ];
  const segmentsAround = BIKE_DETAIL.wheelBodySegments;
  const parts = rings.flatMap(({ inner, outer, top }) => [
    revolve(
      filletProfile(loop(inner, outer, top - ringDepth, top, 1), [0, ringFillet, ringFillet], 2),
      'z',
      {
        segments: segmentsAround,
      },
    ),
    revolve(
      filletProfile(loop(inner, outer, -top, -top + ringDepth, -1), [ringFillet, ringFillet, 0], 2),
      'z',
      {
        segments: segmentsAround,
      },
    ),
  ]);
  return merge(parts);
}

/** One copper insert: rounded bar along +x (radial), across y, depth along +z from 0. */
function insertGeometry(): BufferGeometry {
  const { inner, outer, width, depth, bevel } = WHEEL_DIMENSIONS.inserts;
  const length = outer - inner;
  const shape = roundedRect(length, width, bevel * 1.5, inner + length / 2, 0);
  return new ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
    curveSegments: 2,
  }).translate(0, 0, bevel);
}

/** Insert transforms for both faces of one wheel. */
function insertTransforms(): Matrix4[] {
  const { count, top, depth, phaseDeg } = WHEEL_DIMENSIONS.inserts;
  const transforms: Matrix4[] = [];
  for (let k = 0; k < count; k += 1) {
    const angle = degToRad(phaseDeg) + (k / count) * Math.PI * 2;
    const spin = new Matrix4().makeRotationZ(angle);
    transforms.push(spin.clone().multiply(new Matrix4().makeTranslation(0, 0, top - depth)));
    /* Left face: turned half a revolution about the radial axis, so z mirrors. */
    transforms.push(
      spin
        .clone()
        .multiply(new Matrix4().makeRotationX(Math.PI))
        .multiply(new Matrix4().makeTranslation(0, 0, top - depth)),
    );
  }
  return transforms;
}

/** Toothed belt pulley with lightening windows, on the rear wheel's left face. */
function pulleyGeometry(): BufferGeometry {
  const p = WHEEL_DIMENSIONS.pulley;
  const outline: Vector2[] = [];
  const pitch = (Math.PI * 2) / p.teeth;
  const toothProfile: Pair[] = [
    [0, p.root],
    [0.3, p.root],
    [0.42, p.tip],
    [0.88, p.tip],
    [1, p.root],
  ];
  for (let k = 0; k < p.teeth; k += 1) {
    for (const [fraction, radius] of toothProfile.slice(0, -1)) {
      const angle = (k + fraction) * pitch;
      outline.push(new Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius));
    }
  }
  const shape = new Shape(outline);
  const bore = new Path();
  bore.absarc(0, 0, p.inner, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  for (let k = 0; k < p.windows; k += 1) {
    const middle = (k / p.windows) * Math.PI * 2;
    const half = degToRad(p.windowSpanDeg) / 2;
    const window = new Path();
    window.absarc(0, 0, p.windowOuter, middle - half, middle + half, false);
    window.absarc(0, 0, p.windowInner, middle + half, middle - half, true);
    window.closePath();
    shape.holes.push(window);
  }
  const geometry = extrude(shape, p.to - p.from, 0.0015);
  geometry.translate(0, 0, p.from);
  return geometry;
}

function buildGeometries(spec: TyreSpec): WheelGeometries {
  return {
    tyre: tyreGeometry(spec),
    body: bodyGeometry(),
    rings: ringsGeometry(),
    insert: insertGeometry(),
  };
}

function createWheel(name: string, geometries: WheelGeometries, materials: BikeMaterials): Group {
  const wheel = new Group();
  wheel.name = name;
  mesh(`${name}-tyre`, geometries.tyre, materials.rubber, wheel);
  mesh(`${name}-body`, geometries.body, materials.paint, wheel);
  mesh(`${name}-rings`, geometries.rings, materials.paint, wheel);
  instanced(`${name}-inserts`, geometries.insert, materials.copper, insertTransforms(), wheel);
  return wheel;
}

/**
 * Both wheels: 18 in cast wheels with flat gloss faces and copper-lined slotted bands, on
 * low-profile 240/40 R18 tyres with a procedural tread. Modelled in bike space; each wheel
 * is its own child group centred on its axle so it can spin. Identical sizes share
 * geometry. The rear carries the toothed belt pulley on its left face.
 */
export function createWheels(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'wheels';

  const frontGeometries = buildGeometries(TYRES.front);
  const sameSize = JSON.stringify(TYRES.front) === JSON.stringify(TYRES.rear);
  const rearGeometries = sameSize ? frontGeometries : buildGeometries(TYRES.rear);

  const front = createWheel('wheel-front', frontGeometries, materials);
  front.position.copy(LAYOUT.frontAxle);

  const rear = createWheel('wheel-rear', rearGeometries, materials);
  rear.position.copy(LAYOUT.rearAxle);
  mesh('wheel-rear-pulley', pulleyGeometry(), materials.gloss, rear);

  group.add(front, rear);
  return group;
}
