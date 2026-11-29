import { ExtrudeGeometry, Group, Matrix4, Vector2, type BufferGeometry } from 'three';
import { BIKE_DETAIL, WHEEL_DIMENSIONS, type Pair, type TyreSpec } from '../../config/bike.ts';
import {
  at,
  degToRad,
  filletProfile,
  instanced,
  merge,
  mesh,
  revolve,
  roundedRect,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { tyreSection } from '../tyre.ts';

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
      { segments: segmentsAround },
    ),
    revolve(
      filletProfile(loop(inner, outer, -top, -top + ringDepth, -1), [ringFillet, ringFillet, 0], 2),
      'z',
      { segments: segmentsAround },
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

/**
 * One 18 in cast wheel with a flat gloss face and a copper-lined slotted band on a
 * low-profile tyre with a procedural tread, centred on its axle (z across the wheel).
 */
export function buildWheel(name: string, spec: TyreSpec, materials: BikeMaterials): Group {
  const wheel = new Group();
  wheel.name = name;
  mesh(`${name}-tyre`, tyreGeometry(spec), materials.rubber, wheel);
  mesh(`${name}-body`, bodyGeometry(), materials.paint, wheel);
  mesh(`${name}-rings`, ringsGeometry(), materials.paint, wheel);
  instanced(`${name}-inserts`, insertGeometry(), materials.copper, insertTransforms(), wheel);
  return wheel;
}
