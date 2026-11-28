import {
  BufferGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  LineCurve3,
  Mesh,
  Path,
  Quaternion,
  Shape,
  SplineCurve,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import {
  BIKE_DETAIL,
  type Circle,
  type LoftStation,
  type Pair,
  type Triple,
} from '../config/bike.ts';

/**
 * Procedural building blocks shared by the part modules: lathe profiles, extruded side
 * profiles, tubes along splines and a superellipse loft for the tank and seat.
 */

export const UP = new Vector3(0, 1, 0);

export const vec = (point: Triple): Vector3 => new Vector3(point[0], point[1], point[2]);

export const mirrorZ = (point: Vector3): Vector3 => new Vector3(point.x, point.y, -point.z);

export const degToRad = (value: number): number => (value * Math.PI) / 180;

/** A shadow-casting mesh with a name, the only way parts create meshes. */
export function mesh(
  name: string,
  geometry: BufferGeometry,
  material: Material,
  parent?: Object3D,
): Mesh {
  const result = new Mesh(geometry, material);
  result.name = name;
  result.castShadow = true;
  result.receiveShadow = true;
  parent?.add(result);
  return result;
}

/** Rotates `object` so its local +y points along `direction`. */
export function alignY(object: Object3D, direction: Vector3): void {
  object.quaternion.copy(new Quaternion().setFromUnitVectors(UP, direction.clone().normalize()));
}

export interface RevolveOptions {
  segments?: number;
  /** Partial sweep around a z axis, degrees measured from +x towards +y. */
  fromDeg?: number;
  toDeg?: number;
}

/**
 * Lathe around the chosen axis. Profile points are [radius, position along the axis] and
 * must run counter-clockwise in that plane (outward, then along +axis, then back in) so the
 * faces point outwards.
 */
export function revolve(
  profile: readonly Pair[] | readonly Vector2[],
  axis: 'x' | 'y' | 'z',
  options: RevolveOptions = {},
): BufferGeometry {
  const points = profile.map((point) =>
    point instanceof Vector2 ? point.clone() : new Vector2(point[0], point[1]),
  );
  const segments = options.segments ?? BIKE_DETAIL.latheSegments;
  let phiStart = 0;
  let phiLength = Math.PI * 2;
  if (options.fromDeg !== undefined && options.toDeg !== undefined) {
    phiStart = degToRad(options.fromDeg) + Math.PI / 2;
    phiLength = degToRad(options.toDeg - options.fromDeg);
  }
  const geometry = new LatheGeometry(points, segments, phiStart, phiLength);
  if (axis === 'z') {
    geometry.rotateX(Math.PI / 2);
  } else if (axis === 'x') {
    geometry.rotateZ(-Math.PI / 2);
  }
  return geometry;
}

/** Closed rectangular ring profile, e.g. a brake disc band or copper insert. */
export function ringProfile(inner: number, outer: number, from: number, to: number): Pair[] {
  return [
    [inner, from],
    [outer, from],
    [outer, to],
    [inner, to],
    [inner, from],
  ];
}

/** Solid round bar along an axis, centred on the origin. */
export function barProfile(radius: number, halfLength: number): Pair[] {
  return [
    [0, -halfLength],
    [radius, -halfLength],
    [radius, halfLength],
    [0, halfLength],
  ];
}

/** Smooths a polyline profile with a Catmull-Rom spline. */
export function smoothProfile(points: readonly Vector2[], samples: number): Vector2[] {
  return new SplineCurve([...points]).getPoints(samples);
}

/** Tube along a centripetal Catmull-Rom spline (or a straight line for two points). */
export function tube(points: readonly Vector3[], radius: number): BufferGeometry {
  const [first, second] = points;
  if (first === undefined || second === undefined) {
    throw new Error('tube needs at least two points');
  }
  if (points.length === 2) {
    return new TubeGeometry(new LineCurve3(first, second), 1, radius, BIKE_DETAIL.tubeRadial);
  }
  const curve = new CatmullRomCurve3([...points], false, 'centripetal');
  const segments = Math.max(2, Math.ceil(curve.getLength() * BIKE_DETAIL.tubePerMetre));
  return new TubeGeometry(curve, segments, radius, BIKE_DETAIL.tubeRadial);
}

/**
 * Extrudes a 2D shape along +z from 0 to `depth`. The bevel is taken from inside the
 * outline, so the result keeps the exact outline and depth.
 */
export function extrude(shape: Shape, depth: number, bevel = 0): ExtrudeGeometry {
  const hasBevel = bevel > 0;
  return new ExtrudeGeometry(shape, {
    depth: Math.max(depth - bevel * 2, 0.0001),
    bevelEnabled: hasBevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: BIKE_DETAIL.bevelSegments,
    curveSegments: BIKE_DETAIL.curveSegments,
  });
}

/** Side-profile slab: shape in the x-y plane, extruded across z around `centerZ`. */
export function sideSlab(shape: Shape, halfDepth: number, bevel = 0, centerZ = 0): BufferGeometry {
  const geometry = extrude(shape, halfDepth * 2, bevel);
  geometry.translate(0, 0, centerZ - halfDepth + bevel);
  return geometry;
}

/** Plate: shape in the x-z plane (shape y maps to -z), extruded up along +y from 0. */
export function plate(shape: Shape, thickness: number, bevel = 0): BufferGeometry {
  const geometry = extrude(shape, thickness, bevel);
  geometry.translate(0, 0, bevel);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/** Convex hull (monotone chain), counter-clockwise. */
function convexHull(points: Vector2[]): Vector2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Vector2, a: Vector2, b: Vector2): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const build = (input: Vector2[]): Vector2[] => {
    const chain: Vector2[] = [];
    for (const point of input) {
      while (chain.length >= 2) {
        const a = chain[chain.length - 2];
        const b = chain[chain.length - 1];
        if (a === undefined || b === undefined || cross(a, b, point) > 0) {
          break;
        }
        chain.pop();
      }
      chain.push(point);
    }
    chain.pop();
    return chain;
  };
  return [...build(sorted), ...build([...sorted].reverse())];
}

/** Smooth convex outline wrapped around a set of circles. */
export function hullOfCircles(circles: readonly Circle[]): Shape {
  const samples: Vector2[] = [];
  const count = BIKE_DETAIL.circleSamples;
  for (const [x, y, r] of circles) {
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      samples.push(new Vector2(x + Math.cos(angle) * r, y + Math.sin(angle) * r));
    }
  }
  return new Shape(convexHull(samples));
}

/** Rectangle with rounded corners centred on (cx, cy). */
export function roundedRect(width: number, height: number, radius: number, cx = 0, cy = 0): Shape {
  const x = cx - width / 2;
  const y = cy - height / 2;
  const r = Math.min(radius, width / 2, height / 2);
  const shape = new Shape();
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.absarc(x + width - r, y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x + width, y + height - r);
  shape.absarc(x + width - r, y + height - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x + r, y + height);
  shape.absarc(x + r, y + height - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + r);
  shape.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/** Flat ring (disc with a centre hole). */
export function ringShape(inner: number, outer: number): Shape {
  const shape = new Shape();
  shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  const hole = new Path();
  hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

/** Annular sector between two radii, angles in degrees from +x. */
export function annularSector(inner: number, outer: number, fromDeg: number, toDeg: number): Shape {
  const a0 = degToRad(fromDeg);
  const a1 = degToRad(toDeg);
  const shape = new Shape();
  shape.moveTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
  shape.lineTo(Math.cos(a0) * outer, Math.sin(a0) * outer);
  shape.absarc(0, 0, outer, a0, a1, false);
  shape.lineTo(Math.cos(a1) * inner, Math.sin(a1) * inner);
  shape.absarc(0, 0, inner, a1, a0, true);
  return shape;
}

/** Superellipse loft through stations ordered front to rear. */
export interface Loft {
  geometry: BufferGeometry;
  /** Surface point at length fraction `u` (0 front, 1 rear) and section angle (0 = right). */
  pointAt: (u: number, angle: number) => Vector3;
  /** Centre of the section at `u` (on the waist line). */
  centerAt: (u: number) => Vector3;
}

export interface LoftOptions {
  topExponent: number;
  bottomExponent: number;
  /** Raises the underside along the centre line (frame tunnel). */
  tunnelDepth?: number;
}

const signedPow = (value: number, exponent: number): number =>
  Math.sign(value) * Math.abs(value) ** exponent;

export function loft(stations: readonly LoftStation[], options: LoftOptions): Loft {
  if (stations.length < 2) {
    throw new Error('loft needs at least two stations');
  }
  const outline = new CatmullRomCurve3(
    stations.map((s) => new Vector3(s.x, s.halfWidth, s.top)),
    false,
    'catmullrom',
  );
  const heights = new CatmullRomCurve3(
    stations.map((s) => new Vector3(s.waist, s.bottom, 0)),
    false,
    'catmullrom',
  );
  const tunnel = options.tunnelDepth ?? 0;

  const pointAt = (u: number, angle: number): Vector3 => {
    const { x, y: halfWidth, z: top } = outline.getPoint(u);
    const { x: waist, y: bottom } = heights.getPoint(u);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    if (sin >= 0) {
      const e = 2 / options.topExponent;
      return new Vector3(
        x,
        waist + (top - waist) * Math.abs(sin) ** e,
        halfWidth * signedPow(cos, e),
      );
    }
    const e = 2 / options.bottomExponent;
    const depth = waist - bottom;
    const lift = Math.min(tunnel, depth * 0.7) * Math.abs(sin) ** 6;
    return new Vector3(x, waist - depth * Math.abs(sin) ** e + lift, halfWidth * signedPow(cos, e));
  };

  const centerAt = (u: number): Vector3 => {
    const { x } = outline.getPoint(u);
    const { x: waist } = heights.getPoint(u);
    return new Vector3(x, waist, 0);
  };

  const rings = BIKE_DETAIL.loftLength;
  const around = BIKE_DETAIL.loftAround;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= rings; i += 1) {
    const u = i / rings;
    for (let j = 0; j < around; j += 1) {
      const p = pointAt(u, (j / around) * Math.PI * 2);
      positions.push(p.x, p.y, p.z);
    }
  }
  const index = (i: number, j: number): number => i * around + (j % around);
  for (let i = 0; i < rings; i += 1) {
    for (let j = 0; j < around; j += 1) {
      indices.push(index(i, j), index(i, j + 1), index(i + 1, j));
      indices.push(index(i, j + 1), index(i + 1, j + 1), index(i + 1, j));
    }
  }

  /* Rounded tips: a pole slightly beyond each end station, fanned to the end ring. */
  const pole = (u: number, direction: number): number => {
    const center = centerAt(u);
    const { y: halfWidth, z: top } = outline.getPoint(u);
    const { y: bottom } = heights.getPoint(u);
    const reach = Math.min(halfWidth, (top - bottom) / 2) * 0.6;
    positions.push(center.x + direction * reach, center.y, center.z);
    return positions.length / 3 - 1;
  };
  const front = pole(0, 1);
  const rear = pole(1, -1);
  for (let j = 0; j < around; j += 1) {
    indices.push(front, index(0, j + 1), index(0, j));
    indices.push(rear, index(rings, j), index(rings, j + 1));
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, pointAt, centerAt };
}
