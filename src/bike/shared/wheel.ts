import {
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Path,
  Shape,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import {
  BIKE_DETAIL,
  WHEEL_DIMENSIONS,
  WHEEL_FACE_DETAIL,
  type Pair,
  type TyreSpec,
} from '../../config/bike.ts';
import {
  at,
  castRib,
  degToRad,
  filletProfile,
  instanced,
  merge,
  mesh,
  placement,
  revolve,
  roundedRect,
  socketBoltGeometry,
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

/**
 * Wheel body: left face (mirrored), rim barrel inside the tyre, right face. `profile` is the
 * right half from the rim flange inwards, the whole bodyProfile by default.
 */
function bodyGeometry(
  profile: readonly Pair[] = WHEEL_DIMENSIONS.bodyProfile,
  fillets: readonly number[] = WHEEL_DIMENSIONS.bodyFillets,
): BufferGeometry {
  const right = filletProfile(profile, fillets, 2);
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
 * A run of the right face's profile, lathed, with its copy turned onto the left face, and
 * tangents for the turned finish.
 */
function bothFaces(run: readonly Pair[], fillets: readonly number[]): BufferGeometry {
  const right = revolve(filletProfile(run, fillets, 2), 'z', {
    segments: BIKE_DETAIL.wheelBodySegments,
  });
  return turnedTangents(merge([right, right.clone().rotateY(Math.PI)]));
}

/** Points round a circle, counter-clockwise from +x. */
function circle(radius: number, count: number, cx = 0, cy = 0): Vector2[] {
  return Array.from({ length: count }, (_, k) => {
    const angle = (k / count) * Math.PI * 2;
    return new Vector2(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
  });
}

/**
 * Tangents round the axle for the turned finish of the billet material, so that its
 * highlights fan out smoothly from the axis rather than in facets (the default frame
 * follows each triangle's UVs): the direction round the z axis, kept square to the normal;
 * on a wall that faces round the axis (the side of a hole), the line along the wall.
 */
function turnedTangents(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const tangents = new Float32Array(position.count * 4);
  const n = new Vector3();
  const t = new Vector3();
  const axis = new Vector3(0, 0, 1);
  for (let i = 0; i < position.count; i += 1) {
    n.fromBufferAttribute(normal, i);
    t.set(-position.getY(i), position.getX(i), 0);
    if (t.lengthSq() < 1e-12) {
      t.set(1, 0, 0);
    }
    t.normalize().addScaledVector(n, -n.dot(t));
    if (t.lengthSq() < 0.09) {
      t.crossVectors(n, axis);
    }
    t.normalize();
    tangents.set([t.x, t.y, t.z, 1], i * 4);
  }
  geometry.setAttribute('tangent', new Float32BufferAttribute(tangents, 4));
  return geometry;
}

/**
 * Hub flange on both faces: an annulus with chamfered top edges and its lightening holes,
 * standing on the hub floor round the boss.
 */
function flangeGeometry(): BufferGeometry {
  const f = WHEEL_FACE_DETAIL.flange;
  const around = BIKE_DETAIL.wheelBodySegments;
  const shape = new Shape(circle(f.outer, around));
  shape.holes.push(new Path(circle(f.inner, around).reverse()));
  for (let k = 0; k < f.holes.count; k += 1) {
    const angle = degToRad(f.phaseDeg) + (k / f.holes.count) * Math.PI * 2;
    const hole = circle(
      f.holes.size,
      BIKE_DETAIL.circleSamples / 2,
      Math.cos(angle) * f.holes.radius,
      Math.sin(angle) * f.holes.radius,
    );
    shape.holes.push(new Path(hole.reverse()));
  }
  const right = new ExtrudeGeometry(shape, {
    depth: f.to - f.from - f.bevel * 2,
    bevelEnabled: true,
    bevelThickness: f.bevel,
    bevelSize: f.bevel,
    bevelOffset: -f.bevel,
    bevelSegments: 1,
  }).translate(0, 0, f.from + f.bevel);
  return turnedTangents(merge([right, right.clone().rotateY(Math.PI)]));
}

/** Socket-head bolts of the hub flange, between its holes, on both faces. */
function hubBoltTransforms(): Matrix4[] {
  const f = WHEEL_FACE_DETAIL.flange;
  const { count, radius, size } = f.bolts;
  const transforms: Matrix4[] = [];
  for (let k = 0; k < count; k += 1) {
    const angle = degToRad(f.phaseDeg) + ((k + 0.5) / count) * Math.PI * 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    transforms.push(placement(new Vector3(x, y, f.to), new Vector3(0, 0, 1), size));
    transforms.push(placement(new Vector3(-x, y, -f.to), new Vector3(0, 0, -1), size));
  }
  return transforms;
}

/** Cast ribs from the hub to the lip groove, right face only. */
function ribTransforms(): Matrix4[] {
  const { count, phaseDeg } = WHEEL_FACE_DETAIL.ribs;
  const faceZ = at(WHEEL_FACE_DETAIL.face, 1)[1];
  return Array.from({ length: count }, (_, k) =>
    new Matrix4()
      .makeRotationZ(degToRad(phaseDeg) + (k / count) * Math.PI * 2)
      .setPosition(0, 0, faceZ),
  );
}

/** One rib along +x on the face plane; UVs as on the face: v out from the axis. */
function ribGeometry(): BufferGeometry {
  const r = WHEEL_FACE_DETAIL.ribs;
  const geometry = castRib(
    new Vector3(r.from, 0, 0),
    new Vector3(r.to, 0, 0),
    new Vector3(0, 0, 1),
    r,
  );
  const position = geometry.getAttribute('position');
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    uv[i * 2] = -position.getY(i);
    uv[i * 2 + 1] = position.getX(i);
  }
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return geometry;
}

/**
 * The machined face of the front wheel (WHEEL_FACE_DETAIL): the body ends at the band
 * floor, and the lip, the face with its ribs, and the hub with its flange, holes and bolts
 * take over from there.
 */
function addMachinedFace(name: string, materials: BikeMaterials, wheel: Group): void {
  const d = WHEEL_FACE_DETAIL;
  mesh(`${name}-lip`, bothFaces(d.lip, d.lipFillets), materials.steel, wheel);
  mesh(`${name}-face`, bothFaces(d.face, d.faceFillets), materials.billet, wheel);
  mesh(`${name}-hub`, bothFaces(d.hub, d.hubFillets), materials.billet, wheel);
  mesh(`${name}-hub-flange`, flangeGeometry(), materials.billet, wheel);
  instanced(
    `${name}-hub-bolts`,
    socketBoltGeometry(),
    materials.darkChrome,
    hubBoltTransforms(),
    wheel,
  );
  instanced(`${name}-ribs`, ribGeometry(), materials.billet, ribTransforms(), wheel);
}

/**
 * One 18 in cast wheel with a flat gloss face and a copper-lined slotted band on a
 * low-profile tyre with a procedural tread, centred on its axle (z across the wheel).
 * `machined`: the front wheel's machined face and hub (WHEEL_FACE_DETAIL) in place of the
 * plain face.
 */
export function buildWheel(
  name: string,
  spec: TyreSpec,
  materials: BikeMaterials,
  machined = false,
): Group {
  const wheel = new Group();
  wheel.name = name;
  mesh(`${name}-tyre`, tyreGeometry(spec), materials.rubber, wheel);
  const rim = WHEEL_FACE_DETAIL.rimPoints;
  mesh(
    `${name}-body`,
    machined
      ? bodyGeometry(
          WHEEL_DIMENSIONS.bodyProfile.slice(0, rim),
          WHEEL_DIMENSIONS.bodyFillets.slice(0, rim - 2),
        )
      : bodyGeometry(),
    materials.paint,
    wheel,
  );
  mesh(`${name}-rings`, ringsGeometry(), materials.paint, wheel);
  instanced(`${name}-inserts`, insertGeometry(), materials.copper, insertTransforms(), wheel);
  if (machined) {
    addMachinedFace(name, materials, wheel);
  }
  return wheel;
}
