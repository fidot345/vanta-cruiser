import {
  Box2,
  BufferGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  LatheGeometry,
  LineCurve3,
  Matrix4,
  Mesh,
  Quaternion,
  Shape,
  ShapeUtils,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
  /**
   * Corners of the profile that turn by more than this many degrees stay sharp: the
   * profile is lathed in runs split there, so the faces either side keep their own
   * normals (crisp chamfers, steps and lips) instead of one soft blend over the corner.
   */
  crease?: number;
}

/** Angle in degrees between two directions in a plane. */
function turnDeg(a: Vector2, b: Vector2): number {
  const la = a.length();
  const lb = b.length();
  if (la < 1e-9 || lb < 1e-9) {
    return 0;
  }
  return (Math.acos(Math.min(Math.max(a.dot(b) / (la * lb), -1), 1)) * 180) / Math.PI;
}

/**
 * Indices of the profile points where the profile turns by more than `degrees`. With
 * `exit`, the last point is tested too, against that direction (the cap of a stack).
 */
export function creaseIndices(
  profile: readonly Vector2[],
  degrees: number,
  exit?: Vector2,
): number[] {
  const found: number[] = [];
  const last = profile.length - 1;
  for (let i = 1; i <= last; i += 1) {
    const before = at(profile, i)
      .clone()
      .sub(at(profile, i - 1));
    const after =
      i < last
        ? at(profile, i + 1)
            .clone()
            .sub(at(profile, i))
        : exit;
    if (after !== undefined && turnDeg(before, after) > degrees) {
      found.push(i);
    }
  }
  return found;
}

/** Splits 0..count-1 into runs that share their end points at the given indices. */
function runsBetween(count: number, splits: readonly number[]): [number, number][] {
  const cuts = [0, ...splits.filter((i) => i > 0 && i < count - 1), count - 1];
  const runs: [number, number][] = [];
  for (let k = 0; k < cuts.length - 1; k += 1) {
    runs.push([at(cuts, k), at(cuts, k + 1)]);
  }
  return runs;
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
  const geometry =
    options.crease === undefined
      ? new LatheGeometry(points, segments, phiStart, phiLength)
      : merge(
          runsBetween(points.length, creaseIndices(points, options.crease)).map(
            ([from, to]) =>
              new LatheGeometry(points.slice(from, to + 1), segments, phiStart, phiLength),
          ),
        );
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

/** Superellipse loft surface through stations ordered front to rear (no geometry). */
export interface LoftSurface {
  /** Surface point at length fraction `u` (0 front, 1 rear) and section angle (0 = right). */
  pointAt: (u: number, angle: number) => Vector3;
  /** Centre of the section at `u` (on the waist line). */
  centerAt: (u: number) => Vector3;
  /** Outward unit surface normal at (u, angle). */
  normalAt: (u: number, angle: number) => Vector3;
}

/** Loft surface with its triangulated shell. */
export interface Loft extends LoftSurface {
  geometry: BufferGeometry;
}

export interface LoftOptions {
  topExponent: number;
  bottomExponent: number;
  /** Raises the underside along the centre line (frame tunnel). */
  tunnelDepth?: number;
  /**
   * Surface the underside rests on (a seat pan moulded to the fender): height under
   * (x, z) in the loft frame, or null where there is none. The underside never dips below
   * it and lies on it wherever the station bottom is lower; `blend` rounds the crease
   * where the two meet.
   */
  rest?: { height: (x: number, z: number) => number | null; blend: number };
  /**
   * Share of the lower half, from the waist down, over which the sides step in to the pan
   * width of the stations (LoftStation.pan).
   */
  panTuck?: number;
  /** Rings along the length and points round each ring (BIKE_DETAIL by default). */
  rings?: number;
  around?: number;
}

const signedPow = (value: number, exponent: number): number =>
  Math.sign(value) * Math.abs(value) ** exponent;

/**
 * The loft surface as functions only: parts that sit on a lofted body (gauge, filler cap)
 * read points and normals from it without building the shell.
 */
export function loftSurface(stations: readonly LoftStation[], options: LoftOptions): LoftSurface {
  if (stations.length < 2) {
    throw new Error('loft needs at least two stations');
  }
  const outline = new CatmullRomCurve3(
    stations.map((s) => new Vector3(s.x, s.halfWidth, s.top)),
    false,
    'catmullrom',
  );
  const heights = new CatmullRomCurve3(
    stations.map((s) => new Vector3(s.waist, s.bottom, s.pan ?? 1)),
    false,
    'catmullrom',
  );
  /* Only where a station asks for its own: the others keep the one exponent of the loft. */
  const crowns = stations.some((s) => s.crown !== undefined)
    ? new CatmullRomCurve3(
        stations.map((s) => new Vector3(s.crown ?? options.topExponent, 0, 0)),
        false,
        'catmullrom',
      )
    : null;
  const tunnel = options.tunnelDepth ?? 0;
  const tuck = options.panTuck ?? 1;

  /* Smooth maximum of the station bottom and the rest surface under the point. */
  const restingBottom = (x: number, z: number, bottom: number): number => {
    const surface = options.rest?.height(x, z) ?? null;
    if (surface === null || options.rest === undefined) {
      return bottom;
    }
    const k = options.rest.blend;
    return (bottom + surface + Math.sqrt((bottom - surface) ** 2 + k * k)) / 2;
  };

  const pointAt = (u: number, angle: number): Vector3 => {
    const { x, y: halfWidth, z: top } = outline.getPoint(u);
    const { x: waist, y: bottom, z: pan } = heights.getPoint(u);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    if (sin >= 0) {
      const e = 2 / (crowns?.getPoint(u).x ?? options.topExponent);
      return new Vector3(
        x,
        waist + (top - waist) * Math.abs(sin) ** e,
        halfWidth * signedPow(cos, e),
      );
    }
    const e = 2 / options.bottomExponent;
    const down = Math.abs(sin) ** e;
    /* A narrower pan under the cushion: the sides step in just below the waist. */
    const t = Math.min(down / tuck, 1);
    const z = halfWidth * signedPow(cos, e) * (1 - (1 - pan) * t * t * (3 - 2 * t));
    const depth = waist - restingBottom(x, z, bottom);
    const lift = Math.max(Math.min(tunnel, depth * 0.7), 0) * Math.abs(sin) ** 6;
    return new Vector3(x, waist - depth * down + lift, z);
  };

  const centerAt = (u: number): Vector3 => {
    const { x } = outline.getPoint(u);
    const { x: waist } = heights.getPoint(u);
    return new Vector3(x, waist, 0);
  };

  const normalAt = (u: number, angle: number): Vector3 => {
    const du = 1e-3;
    const da = 1e-3;
    const alongU = pointAt(Math.min(u + du, 1), angle).sub(pointAt(Math.max(u - du, 0), angle));
    const alongA = pointAt(u, angle + da).sub(pointAt(u, angle - da));
    const normal = alongU.cross(alongA).normalize();
    const outward = pointAt(u, angle).sub(centerAt(u));
    return normal.dot(outward) < 0 ? normal.negate() : normal;
  };

  return { pointAt, centerAt, normalAt };
}

export function loft(stations: readonly LoftStation[], options: LoftOptions): Loft {
  const surface = loftSurface(stations, options);
  const { pointAt, centerAt } = surface;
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

  const rings = options.rings ?? BIKE_DETAIL.loftLength;
  const around = options.around ?? BIKE_DETAIL.loftAround;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  /* UVs in metres: u along the length (x), v around the section from the underside. */
  for (let i = 0; i <= rings; i += 1) {
    const u = i / rings;
    let previous: Vector3 | null = null;
    let travelled = 0;
    for (let j = 0; j < around; j += 1) {
      /* Start at the underside so the UV seam stays hidden. */
      const p = pointAt(u, -Math.PI / 2 + (j / around) * Math.PI * 2);
      travelled += previous === null ? 0 : p.distanceTo(previous);
      previous = p;
      positions.push(p.x, p.y, p.z);
      uvs.push(p.x, travelled);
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
    uvs.push(center.x + direction * reach, 0);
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
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { ...surface, geometry };
}

/**
 * Skins closed rings of equal point count (front to back) into a shell. Rings must wind
 * counter-clockwise when seen from the front (looking down the shell from its first ring
 * towards the last) for outward faces. UV: u around, v along in ring order.
 */
export function skin(rings: readonly (readonly Vector3[])[]): BufferGeometry {
  const around = at(rings, 0).length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  rings.forEach((ring, i) => {
    if (ring.length !== around) {
      throw new Error('skin rings need equal point counts');
    }
    for (let j = 0; j <= around; j += 1) {
      const p = at(ring, j % around);
      positions.push(p.x, p.y, p.z);
      uvs.push(j / around, i / (rings.length - 1));
    }
  });
  const stride = around + 1;
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let j = 0; j < around; j += 1) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Thin open shell between two grids of points of the same size, ring by ring: the outer
 * face, the inner face and the four strips that close the rim. Each keeps its own normals, so
 * the faces shade smoothly right up to a crisp rim. Seen from outside, the points of a ring
 * run to the left of the way the rings go.
 */
export function shellBetween(
  outer: readonly (readonly Vector3[])[],
  inner: readonly (readonly Vector3[])[],
): BufferGeometry {
  const rows = outer.length;
  const columns = at(outer, 0).length;
  const face = (grid: (i: number, j: number) => Vector3, n: number, m: number): BufferGeometry => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < m; j += 1) {
        const p = grid(i, j);
        positions.push(p.x, p.y, p.z);
        uvs.push(j / (m - 1), i / (n - 1));
        if (i > 0 && j > 0) {
          const d = i * m + j;
          const c = d - 1;
          const b = d - m;
          const a = b - 1;
          indices.push(a, c, b, b, c, d);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  };
  const out = (i: number, j: number): Vector3 => at(at(outer, i), j);
  const into = (i: number, j: number): Vector3 => at(at(inner, i), j);
  const lastRow = rows - 1;
  const lastColumn = columns - 1;
  return merge([
    face(out, rows, columns),
    face((i, j) => into(i, lastColumn - j), rows, columns),
    /* The rim: first and last ring, then the first and last point of every ring. */
    face((i, j) => (i === 0 ? into(0, j) : out(0, j)), 2, columns),
    face((i, j) => (i === 0 ? out(lastRow, j) : into(lastRow, j)), 2, columns),
    face((i, j) => (j === 0 ? into(i, 0) : out(i, 0)), rows, 2),
    face((i, j) => (j === 0 ? out(i, lastColumn) : into(i, lastColumn)), rows, 2),
  ]);
}

export interface StripSample {
  point: Vector3;
  /** Outward surface normal under the strip. */
  normal: Vector3;
  halfWidth: number;
  /** Height above the surface. */
  height: number;
}

/**
 * Raised strip lying on a surface (inlaid pin stripes, a console, a welt): each sample
 * gets a superellipse section across the surface, flat on it. Exponent 2 gives a domed
 * inlay, larger values a flat-topped panel with rounded edges.
 */
export function surfaceStrip(
  samples: readonly StripSample[],
  exponent = 2,
  across = 9,
): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const count = samples.length;
  let travelled = 0;
  for (let i = 0; i < count; i += 1) {
    const sample = at(samples, i);
    const prev = at(samples, Math.max(i - 1, 0)).point;
    const next = at(samples, Math.min(i + 1, count - 1)).point;
    const tangent = next.clone().sub(prev).normalize();
    const side = tangent.clone().cross(sample.normal).normalize();
    const up = side.clone().cross(tangent).normalize();
    if (i > 0) {
      travelled += sample.point.distanceTo(at(samples, i - 1).point);
    }
    for (let j = 0; j < across; j += 1) {
      const a = (j / (across - 1)) * Math.PI;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const x = Math.sign(cos) * Math.abs(cos) ** (2 / exponent) * sample.halfWidth;
      const y = Math.abs(sin) ** (2 / exponent) * sample.height;
      const p = sample.point.clone().addScaledVector(side, x).addScaledVector(up, y);
      positions.push(p.x, p.y, p.z);
      uvs.push(j / (across - 1), travelled);
    }
  }
  for (let i = 0; i < count - 1; i += 1) {
    for (let j = 0; j < across - 1; j += 1) {
      const a = i * across + j;
      const b = a + across;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/* ------------------------------------------------------------------------------------------
 * Stage 3 helpers: fillets, swept sections, instancing, fasteners.
 * ---------------------------------------------------------------------------------------- */

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/** Checked array access for geometry code (noUncheckedIndexedAccess). */
export function at<T>(list: readonly T[], index: number): T {
  const item = list[index < 0 ? list.length + index : index];
  if (item === undefined) {
    throw new Error(`index ${index} is out of range`);
  }
  return item;
}

/** Spherical interpolation between two vectors of equal length around a centre. */
function arcPoints(center: Vector3, from: Vector3, to: Vector3, segments: number): Vector3[] {
  const a = from.clone().sub(center);
  const b = to.clone().sub(center);
  const angle = a.angleTo(b);
  const sin = Math.sin(angle);
  const points: Vector3[] = [];
  for (let k = 0; k <= segments; k += 1) {
    const s = k / segments;
    if (sin < 1e-6) {
      points.push(from.clone().lerp(to, s));
      continue;
    }
    const p = a
      .clone()
      .multiplyScalar(Math.sin((1 - s) * angle) / sin)
      .addScaledVector(b, Math.sin(s * angle) / sin);
    points.push(center.clone().add(p));
  }
  return points;
}

/**
 * Replaces every interior corner of a polyline with a circular arc of the given radius
 * (one value for all corners or one per corner). Radii are clamped so neighbouring arcs
 * never overlap. Small radii keep bends sharp, as on a bent steel bar.
 */
export function filletPath(
  points: readonly Vector3[],
  radius: number | readonly number[],
  arcSegments: number = BIKE_DETAIL.filletSegments,
): Vector3[] {
  if (points.length < 3) {
    return points.map((point) => point.clone());
  }
  const result: Vector3[] = [at(points, 0).clone()];
  const last = points.length - 1;
  for (let i = 1; i < last; i += 1) {
    const prev = at(points, i - 1);
    const corner = at(points, i);
    const next = at(points, i + 1);
    const dirIn = corner.clone().sub(prev);
    const lenIn = dirIn.length();
    dirIn.divideScalar(lenIn);
    const dirOut = next.clone().sub(corner);
    const lenOut = dirOut.length();
    dirOut.divideScalar(lenOut);
    const turn = Math.acos(clamp(dirIn.dot(dirOut), -1, 1));
    const wanted = typeof radius === 'number' ? radius : (radius[i - 1] ?? 0);
    if (turn < 1e-4 || wanted <= 0) {
      result.push(corner.clone());
      continue;
    }
    const reachIn = i === 1 ? lenIn * 0.98 : lenIn / 2;
    const reachOut = i === last - 1 ? lenOut * 0.98 : lenOut / 2;
    const tangent = Math.min(wanted * Math.tan(turn / 2), reachIn, reachOut);
    const r = tangent / Math.tan(turn / 2);
    const start = corner.clone().addScaledVector(dirIn, -tangent);
    const end = corner.clone().addScaledVector(dirOut, tangent);
    const bisector = dirOut.clone().sub(dirIn).normalize();
    const center = corner.clone().addScaledVector(bisector, r / Math.cos(turn / 2));
    const segments = Math.max(2, Math.ceil((arcSegments * turn) / (Math.PI / 2)));
    result.push(...arcPoints(center, start, end, segments));
  }
  result.push(at(points, last).clone());
  return result;
}

/** 2D variant of filletPath for lathe and extrude profiles. */
export function filletProfile(
  points: readonly Pair[],
  radius: number | readonly number[],
  arcSegments: number = BIKE_DETAIL.filletSegments,
): Vector2[] {
  return filletPath(
    points.map(([x, y]) => new Vector3(x, y, 0)),
    radius,
    arcSegments,
  ).map((p) => new Vector2(p.x, p.y));
}

/** Cumulative arc length fractions (0..1) of a polyline. */
export function lengthFractions(points: readonly Vector2[] | readonly Vector3[]): number[] {
  const list: readonly (Vector2 | Vector3)[] = points;
  const lengths = [0];
  let total = 0;
  for (let i = 1; i < list.length; i += 1) {
    const a = at(list, i - 1);
    const b = at(list, i);
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a instanceof Vector3 && b instanceof Vector3 ? a.z - b.z : 0;
    total += Math.hypot(dx, dy, dz);
    lengths.push(total);
  }
  return lengths.map((length) => (total > 0 ? length / total : 0));
}

/** Total length of a polyline. */
export function pathLength(points: readonly Vector3[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += at(points, i).distanceTo(at(points, i - 1));
  }
  return total;
}

/** Inserts points so no segment of the polyline is longer than `maxStep`. */
export function densify(points: readonly Vector3[], maxStep: number): Vector3[] {
  const result: Vector3[] = [];
  points.forEach((point, i) => {
    if (i > 0) {
      const previous = at(points, i - 1);
      const steps = Math.ceil(previous.distanceTo(point) / maxStep);
      for (let k = 1; k < steps; k += 1) {
        result.push(previous.clone().lerp(point, k / steps));
      }
    }
    result.push(point.clone());
  });
  return result;
}

/** Resamples a 2D polyline at `count` points evenly spaced along its length. */
export function resampleProfile(points: readonly Vector2[], count: number): Vector2[] {
  const fractions = lengthFractions(points);
  const result: Vector2[] = [];
  let segment = 1;
  for (let k = 0; k < count; k += 1) {
    const f = k / (count - 1);
    while (segment < points.length - 1 && at(fractions, segment) < f) {
      segment += 1;
    }
    const f0 = at(fractions, segment - 1);
    const f1 = at(fractions, segment);
    const s = f1 > f0 ? (f - f0) / (f1 - f0) : 0;
    result.push(
      at(points, segment - 1)
        .clone()
        .lerp(at(points, segment), clamp(s, 0, 1)),
    );
  }
  return result;
}

export type SweepValue = number | ((t: number) => number);

export interface SweepOptions {
  /** Section radius along the frame normal, constant or by length fraction 0..1. */
  radius: SweepValue;
  /** Section radius along the binormal; defaults to `radius` (round section). */
  radiusB?: SweepValue;
  radial?: number;
  /** Initial direction of the section's first axis; projected off the first tangent. */
  normalHint?: Vector3;
  /** Flat end caps. */
  caps?: boolean;
  /** Closed loop (belt): the last point connects back to the first. */
  closed?: boolean;
}

const valueAt = (value: SweepValue, t: number): number =>
  typeof value === 'number' ? value : value(t);

/** Rotation-minimising frames along a polyline. */
function transportFrames(
  points: readonly Vector3[],
  closed: boolean,
  hint: Vector3 | undefined,
): { tangents: Vector3[]; normals: Vector3[] } {
  const count = points.length;
  const tangents = points.map((_, i) => {
    if (closed && (i === 0 || i === count - 1)) {
      return at(points, 1)
        .clone()
        .sub(at(points, count - 2))
        .normalize();
    }
    const prev = at(points, Math.max(i - 1, 0));
    const next = at(points, Math.min(i + 1, count - 1));
    return next.clone().sub(prev).normalize();
  });
  const first = at(tangents, 0);
  const start = hint?.clone().normalize() ?? new Vector3(0, 0, 1);
  if (Math.abs(start.dot(first)) > 0.98) {
    start.set(first.y, -first.x, 0.3).normalize();
  }
  const normals: Vector3[] = [
    start.sub(first.clone().multiplyScalar(start.dot(first))).normalize(),
  ];
  for (let i = 1; i < count; i += 1) {
    const before = at(tangents, i - 1);
    const now = at(tangents, i);
    const axis = before.clone().cross(now);
    const n = at(normals, i - 1).clone();
    const sinAngle = axis.length();
    if (sinAngle > 1e-7) {
      n.applyAxisAngle(axis.normalize(), Math.atan2(sinAngle, before.dot(now)));
    }
    normals.push(n.sub(now.clone().multiplyScalar(n.dot(now))).normalize());
  }
  return { tangents, normals };
}

export interface SectionSweepOptions {
  /** Initial direction of the section's first axis; projected off the first tangent. */
  normalHint?: Vector3;
  /** Section scale by length fraction 0..1 (a tapering lever). */
  scale?: (t: number) => number;
}

/**
 * Sweeps a polygon section ([along the frame normal, along the binormal], convex) along a
 * polyline with rotation-minimising frames, flat shaded and capped at both ends: forged
 * levers and arms with crisp chamfers, whose every facet carries its own highlight.
 */
export function sectionSweep(
  path: readonly Vector3[],
  section: readonly Pair[],
  options: SectionSweepOptions = {},
): BufferGeometry {
  const fractions = lengthFractions(path);
  const { tangents, normals } = transportFrames(path, false, options.normalHint);
  const rings = path.map((point, i) => {
    const normal = at(normals, i);
    const binormal = at(tangents, i).clone().cross(normal);
    const s = options.scale?.(at(fractions, i)) ?? 1;
    return section.map(([a, b]) =>
      point
        .clone()
        .addScaledVector(normal, a * s)
        .addScaledVector(binormal, b * s),
    );
  });
  /* Wind the rings so the skin faces outwards. */
  const first = at(rings, 0);
  const probe = at(first, 1).clone().sub(at(first, 0)).cross(at(tangents, 0));
  const outward = at(first, 0).clone().add(at(first, 1)).multiplyScalar(0.5).sub(at(path, 0));
  const ordered = probe.dot(outward) < 0 ? rings : rings.map((ring) => [...ring].reverse());
  const body = skin(ordered).toNonIndexed();
  body.deleteAttribute('normal');
  const parts = [body];
  for (const [ring, direction] of [
    [at(ordered, 0), at(tangents, 0).clone().negate()],
    [at(ordered, -1), at(tangents, -1)],
  ] as const) {
    const centre = ring.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(ring.length);
    const positions: number[] = [];
    ring.forEach((p, j) => {
      const q = at(ring, (j + 1) % ring.length);
      const facing = p.clone().sub(centre).cross(q.clone().sub(centre)).dot(direction) > 0;
      const [u, v] = facing ? [p, q] : [q, p];
      positions.push(centre.x, centre.y, centre.z, u.x, u.y, u.z, v.x, v.y, v.z);
    });
    const cap = new BufferGeometry();
    cap.setAttribute('position', new Float32BufferAttribute(positions, 3));
    parts.push(cap);
  }
  const geometry = merge(parts);
  geometry.computeVertexNormals();
  return geometry;
}

/** Convex section of a forged bar: half sizes across its two axes, every corner chamfered. */
export function chamferedSection(half: number, halfDepth: number, chamfer: number): Pair[] {
  return [
    [half, halfDepth - chamfer],
    [half - chamfer, halfDepth],
    [-half + chamfer, halfDepth],
    [-half, halfDepth - chamfer],
    [-half, -halfDepth + chamfer],
    [-half + chamfer, -halfDepth],
    [half - chamfer, -halfDepth],
    [half, -halfDepth + chamfer],
  ];
}

/**
 * Sweeps an elliptic section along a polyline with rotation-minimising frames. Unlike
 * TubeGeometry it keeps sharp fillets exact (no spline smoothing) and supports tapering,
 * oval sections and caps. UV: u around the section, v along the length in metres.
 */
export function sweep(path: readonly Vector3[], options: SweepOptions): BufferGeometry {
  const closed = options.closed ?? false;
  const points = closed ? [...path, at(path, 0)] : [...path];
  const count = points.length;
  if (count < 2) {
    throw new Error('sweep needs at least two points');
  }
  const radial = options.radial ?? BIKE_DETAIL.tubeRadial;
  const fractions = lengthFractions(points);
  const totalLength = pathLength(points);
  const { tangents, normals } = transportFrames(points, closed, options.normalHint);

  const positions: number[] = [];
  const normalData: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const radiusB = options.radiusB ?? options.radius;
  const delta = 1e-3;

  for (let i = 0; i < count; i += 1) {
    const f = at(fractions, i);
    const ra = valueAt(options.radius, f);
    const rb = valueAt(radiusB, f);
    const slope =
      totalLength > 0
        ? (valueAt(options.radius, Math.min(f + delta, 1)) -
            valueAt(options.radius, Math.max(f - delta, 0))) /
          (2 * delta * totalLength)
        : 0;
    const t = at(tangents, i);
    const n = at(normals, i);
    const b = t.clone().cross(n);
    const center = at(points, i);
    for (let j = 0; j <= radial; j += 1) {
      const angle = (j / radial) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(
        center.x + n.x * cos * ra + b.x * sin * rb,
        center.y + n.y * cos * ra + b.y * sin * rb,
        center.z + n.z * cos * ra + b.z * sin * rb,
      );
      const outward = n
        .clone()
        .multiplyScalar(cos * rb)
        .addScaledVector(b, sin * ra)
        .normalize()
        .addScaledVector(t, -slope)
        .normalize();
      normalData.push(outward.x, outward.y, outward.z);
      uvs.push(j / radial, f * totalLength);
    }
  }
  const ring = radial + 1;
  for (let i = 0; i < count - 1; i += 1) {
    for (let j = 0; j < radial; j += 1) {
      const a = i * ring + j;
      const b = a + ring;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  if ((options.caps ?? false) && !closed) {
    for (const [index, sign] of [
      [0, -1],
      [count - 1, 1],
    ] as const) {
      const direction = at(tangents, index).clone().multiplyScalar(sign);
      const centerIndex = positions.length / 3;
      const center = at(points, index);
      positions.push(center.x, center.y, center.z);
      normalData.push(direction.x, direction.y, direction.z);
      uvs.push(0.5, 0.5);
      for (let j = 0; j <= radial; j += 1) {
        const source = (index * ring + j) * 3;
        positions.push(
          positions[source] ?? 0,
          positions[source + 1] ?? 0,
          positions[source + 2] ?? 0,
        );
        normalData.push(direction.x, direction.y, direction.z);
        uvs.push(0.5 + Math.cos((j / radial) * Math.PI * 2) / 2, 0.5);
      }
      for (let j = 0; j < radial; j += 1) {
        const a = centerIndex + 1 + j;
        if (sign > 0) {
          indices.push(centerIndex, a, a + 1);
        } else {
          indices.push(centerIndex, a + 1, a);
        }
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normalData, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * Cuts one end of a straight swept tube on a mitre plane: the ring at that end is slid
 * along the tube axis onto the plane through `corner` with normal `planeNormal`. Two tubes
 * cut on the same plane meet in a sharp welded corner with a crisp crease (the pointed
 * bends of the ape-hanger). The end segment must be longer than the slide.
 */
export function mitreEnd(
  geometry: BufferGeometry,
  end: 'start' | 'end',
  radial: number,
  corner: Vector3,
  axis: Vector3,
  planeNormal: Vector3,
): void {
  const position = geometry.getAttribute('position');
  const ring = radial + 1;
  const rings = Math.floor(position.count / ring);
  const first = end === 'start' ? 0 : (rings - 1) * ring;
  const along = axis.clone().normalize();
  const normal = planeNormal.clone().normalize();
  const denominator = along.dot(normal);
  const point = new Vector3();
  for (let j = 0; j < ring; j += 1) {
    point.fromBufferAttribute(position, first + j);
    const slide = -point.clone().sub(corner).dot(normal) / denominator;
    point.addScaledVector(along, slide);
    position.setXYZ(first + j, point.x, point.y, point.z);
  }
  position.needsUpdate = true;
  geometry.computeBoundingSphere();
}

/** Points along a centripetal Catmull-Rom curve, about `perMetre` samples per metre. */
export function smoothPath(
  points: readonly Vector3[],
  perMetre: number = BIKE_DETAIL.tubePerMetre,
): Vector3[] {
  if (points.length < 3) {
    return points.map((point) => point.clone());
  }
  const curve = new CatmullRomCurve3([...points], false, 'centripetal');
  return curve.getPoints(Math.max(8, Math.ceil(curve.getLength() * perMetre)));
}

/** Matrix for an instance at `position`, local +y turned to `direction`, scaled and spun. */
export function placement(
  position: Vector3,
  direction: Vector3 = UP,
  scale: Vector3 | number = 1,
  spin = 0,
): Matrix4 {
  const quaternion = new Quaternion().setFromUnitVectors(UP, direction.clone().normalize());
  if (spin !== 0) {
    quaternion.multiply(new Quaternion().setFromAxisAngle(UP, spin));
  }
  const size = typeof scale === 'number' ? new Vector3(scale, scale, scale) : scale;
  return new Matrix4().compose(position, quaternion, size);
}

/**
 * Matrix for an instance whose local +y runs along `along` and whose local +x turns as
 * close to `outward` as the first allows (a clamp screw facing out, a flange ear up).
 */
export function framePlacement(
  position: Vector3,
  along: Vector3,
  outward: Vector3,
  scale: Vector3 | number = 1,
): Matrix4 {
  const y = along.clone().normalize();
  let x = outward.clone().addScaledVector(y, -outward.dot(y));
  if (x.lengthSq() < 1e-8) {
    x = new Vector3(1, 0, 0).addScaledVector(y, -y.x);
  }
  x.normalize();
  const z = x.clone().cross(y);
  const size = typeof scale === 'number' ? new Vector3(scale, scale, scale) : scale;
  return new Matrix4().makeBasis(x, y, z).scale(size).setPosition(position);
}

/** Lathe profile [radius, axial] of a ring with chamfered edges (bands, collars, seams). */
export function bandProfile(inner: number, outer: number, from: number, to: number): Pair[] {
  const chamfer = Math.min((outer - inner) * 0.6, (to - from) * 0.3);
  return [
    [inner, from],
    [outer - chamfer, from],
    [outer, from + chamfer],
    [outer, to - chamfer],
    [outer - chamfer, to],
    [inner, to],
  ];
}

/** InstancedMesh for repeated details (fins, bolts, stitches, inserts). */
export function instanced(
  name: string,
  geometry: BufferGeometry,
  material: Material,
  transforms: readonly Matrix4[],
  parent?: Object3D,
): InstancedMesh {
  const result = new InstancedMesh(geometry, material, transforms.length);
  result.name = name;
  transforms.forEach((matrix, index) => {
    result.setMatrixAt(index, matrix);
  });
  result.instanceMatrix.needsUpdate = true;
  result.computeBoundingSphere();
  result.castShadow = true;
  result.receiveShadow = true;
  parent?.add(result);
  return result;
}

/** Merges geometries that share one material into a single draw; frees the inputs. */
export function merge(geometries: readonly BufferGeometry[]): BufferGeometry {
  const allIndexed = geometries.every((geometry) => geometry.index !== null);
  const prepared = geometries.map((geometry) => {
    const flat = allIndexed || geometry.index === null ? geometry : geometry.toNonIndexed();
    if (!flat.hasAttribute('uv')) {
      const count = flat.getAttribute('position').count;
      flat.setAttribute('uv', new Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    return flat;
  });
  /* mergeGeometries returns null for incompatible inputs (not reflected in its types). */
  const merged = mergeGeometries(prepared) as BufferGeometry | null;
  if (merged === null) {
    throw new Error('geometries could not be merged');
  }
  for (const geometry of new Set([...geometries, ...prepared])) {
    geometry.dispose();
  }
  return merged;
}

/**
 * Hex bolt head with a washer, standing on the origin along +y. Unit size: 1 across the
 * washer, scaled per instance. Six lathe segments make the hex; the top edge is chamfered.
 */
export function hexBoltGeometry(): BufferGeometry {
  const head = new LatheGeometry(
    [
      new Vector2(0, 0.12),
      new Vector2(0.37, 0.12),
      new Vector2(0.37, 0.52),
      new Vector2(0.3, 0.6),
      new Vector2(0, 0.6),
    ],
    6,
    Math.PI / 6,
  );
  const washer = new LatheGeometry(
    [new Vector2(0, 0), new Vector2(0.5, 0), new Vector2(0.5, 0.12), new Vector2(0, 0.12)],
    16,
  );
  return merge([head, washer]);
}

/** Button-head socket screw used on custom covers: domed cap with a hex recess, along +y. */
export function buttonBoltGeometry(): BufferGeometry {
  return new LatheGeometry(
    [
      new Vector2(0, 0.18),
      new Vector2(0.16, 0.18),
      new Vector2(0.18, 0.3),
      new Vector2(0.3, 0.34),
      new Vector2(0.43, 0.29),
      new Vector2(0.5, 0.16),
      new Vector2(0.5, 0),
      new Vector2(0, 0),
    ].reverse(),
    12,
  );
}

/**
 * Socket-head cap screw standing on the origin along +y: unit size 1 across the round head,
 * 0.6 high, a chamfered top edge and a hex socket half the head across, 0.3 deep.
 */
export function socketBoltGeometry(): BufferGeometry {
  const head = new LatheGeometry(
    [new Vector2(0.5, 0), new Vector2(0.5, 0.54), new Vector2(0.44, 0.6), new Vector2(0.25, 0.6)],
    16,
  );
  const socket = new LatheGeometry(
    [new Vector2(0.289, 0.599), new Vector2(0.289, 0.3), new Vector2(0, 0.25)],
    6,
  );
  return merge([head, socket]);
}

/**
 * Stack of superellipse rings along +z, skinned into a shell and closed by a fan at the
 * last ring: a domed oval cover, a trim ring, a backplate. `profile` is [inset, z] per
 * ring, the inset shrinking both half axes (negative grows them).
 */
export function ovalStack(
  halfWidth: number,
  halfHeight: number,
  exponent: number,
  profile: readonly Pair[],
  segments: number,
  capEnd = true,
  crease?: number,
): BufferGeometry {
  if (crease !== undefined) {
    const rings = profile.map(([inset]) =>
      superellipsePoints(halfWidth - inset, halfHeight - inset, exponent, segments),
    );
    return creasedStack(rings, profile, 1, crease, capEnd);
  }
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  /* Rings close on themselves (no seam vertex), so the shading has no seam. */
  const row = segments;
  profile.forEach(([inset, z], i) => {
    for (let j = 0; j < segments; j += 1) {
      const angle = (j / segments) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(
        (halfWidth - inset) * Math.sign(cos) * Math.abs(cos) ** (2 / exponent),
        (halfHeight - inset) * Math.sign(sin) * Math.abs(sin) ** (2 / exponent),
        z,
      );
      uvs.push(j / segments, i / Math.max(profile.length - 1, 1));
    }
  });
  for (let i = 0; i < profile.length - 1; i += 1) {
    for (let j = 0; j < segments; j += 1) {
      const a = i * row + j;
      const a1 = i * row + ((j + 1) % segments);
      indices.push(a, a1, a + row, a1, a1 + row, a + row);
    }
  }
  if (capEnd) {
    const last = (profile.length - 1) * row;
    const center = positions.length / 3;
    positions.push(0, 0, at(profile, -1)[1]);
    uvs.push(0.5, 1);
    for (let j = 0; j < segments; j += 1) {
      indices.push(center, last + j, last + ((j + 1) % segments));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Stack of outlines along +z (or -z with `facing` -1), each ring at its own z, skinned into
 * a shell and closed by a fan at the last ring. Rings need equal point counts and run
 * counter-clockwise; they close on themselves, so the shading has no seam.
 */
export function outlineStack(
  rings: readonly (readonly Vector2[])[],
  zs: readonly number[],
  capEnd = true,
  facing: 1 | -1 = 1,
): BufferGeometry {
  const count = at(rings, 0).length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  rings.forEach((ring, i) => {
    if (ring.length !== count) {
      throw new Error('outlineStack rings need equal point counts');
    }
    const ordered = facing > 0 ? ring : [...ring].reverse();
    for (const [j, point] of ordered.entries()) {
      positions.push(point.x, point.y, facing * at(zs, i));
      uvs.push(j / count, i / Math.max(rings.length - 1, 1));
    }
  });
  for (let i = 0; i < rings.length - 1; i += 1) {
    for (let j = 0; j < count; j += 1) {
      const a = i * count + j;
      const a1 = i * count + ((j + 1) % count);
      indices.push(a, a1, a + count, a1, a1 + count, a + count);
    }
  }
  if (capEnd) {
    const last = (rings.length - 1) * count;
    const ring = at(rings, -1);
    const center = ring.reduce((sum, p) => sum.add(p), new Vector2()).divideScalar(count);
    const index = positions.length / 3;
    positions.push(center.x, center.y, facing * at(zs, -1));
    uvs.push(0.5, 1);
    for (let j = 0; j < count; j += 1) {
      indices.push(index, last + j, last + ((j + 1) % count));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Where a ray from `origin` (inside the convex polygon) along `direction` leaves it. */
function rayExit(polygon: readonly Vector2[], origin: Vector2, direction: Vector2): Vector2 {
  let nearest = Infinity;
  polygon.forEach((a, i) => {
    const edge = at(polygon, (i + 1) % polygon.length)
      .clone()
      .sub(a);
    const denominator = direction.cross(edge);
    if (Math.abs(denominator) < 1e-14) {
      return;
    }
    const offset = a.clone().sub(origin);
    const t = offset.cross(edge) / denominator;
    const u = offset.cross(direction) / denominator;
    if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) {
      nearest = Math.min(nearest, t);
    }
  });
  return origin.clone().addScaledVector(direction, Number.isFinite(nearest) ? nearest : 0);
}

/**
 * Stack of outlines as in outlineStack, split into bands at the rings where the profile
 * ([inset, z] per ring) turns by more than `crease` degrees: chamfers, steps, lips and a
 * flat face meet in sharp edges, while fillets inside a band stay smooth. The cap runs
 * inwards flat from the last ring, so it is split off too when the face meets it at an
 * edge.
 */
function creasedStack(
  rings: readonly (readonly Vector2[])[],
  profile: readonly Pair[],
  facing: 1 | -1,
  crease: number,
  capEnd = true,
): BufferGeometry {
  const zs = profile.map(([, z]) => z);
  const splits = creaseIndices(
    profile.map(([inset, z]) => new Vector2(inset, z)),
    crease,
    capEnd ? new Vector2(1, 0) : undefined,
  );
  const last = rings.length - 1;
  const sharpCap = splits.includes(last);
  const parts = runsBetween(rings.length, splits).map(([from, to]) =>
    outlineStack(
      rings.slice(from, to + 1),
      zs.slice(from, to + 1),
      capEnd && to === last && !sharpCap,
      facing,
    ),
  );
  if (capEnd && sharpCap) {
    parts.push(outlineStack([at(rings, last)], [at(zs, last)], true, facing));
  }
  return merge(parts);
}

/**
 * Cast cover or case shell from a hull of circles: `profile` is [inset, z] per ring, the
 * inset taken off every circle (so each ring is the exact offset outline). A chamfered
 * gasket flange, a rounded rim and a domed face come from a few rings.
 */
export function hullStack(
  circles: readonly Circle[],
  profile: readonly Pair[],
  count: number,
  facing: 1 | -1 = 1,
  crease?: number,
): BufferGeometry {
  const outline = (inset: number): Shape =>
    hullOfCircles(circles.map(([x, y, r]): Circle => [x, y, Math.max(r - inset, 0.002)]));
  if (crease !== undefined) {
    /* Every ring takes its points on the same rays from the centre of the lobes, so the
       rings line up point for point and the skin between them never twists. */
    const centre = circles
      .reduce((sum, [x, y]) => sum.add(new Vector2(x, y)), new Vector2())
      .divideScalar(circles.length);
    const rays = outline(at(profile, 0)[0])
      .getSpacedPoints(count)
      .slice(0, count)
      .map((p) => p.clone().sub(centre));
    const rayRings = profile.map(([inset]) => {
      const polygon = outline(inset).getPoints();
      return rays.map((ray) => rayExit(polygon, centre, ray));
    });
    return creasedStack(rayRings, profile, facing, crease);
  }
  const rings = profile.map(([inset]) => outline(inset).getSpacedPoints(count).slice(0, count));
  return outlineStack(
    rings,
    profile.map(([, z]) => z),
    true,
    facing,
  );
}

/**
 * Cover screw on a flat washer, standing on the origin along +y: unit size 1 across the
 * washer; a domed button head with a hex recess on top.
 */
export function washerBoltGeometry(): BufferGeometry {
  const washer = new LatheGeometry(
    [new Vector2(0, 0), new Vector2(0.5, 0), new Vector2(0.5, 0.06), new Vector2(0.44, 0.1)],
    12,
  );
  const head = new LatheGeometry(
    [
      new Vector2(0.36, 0.1),
      new Vector2(0.36, 0.2),
      new Vector2(0.27, 0.34),
      new Vector2(0.14, 0.36),
      new Vector2(0.12, 0.28),
      new Vector2(0, 0.28),
    ],
    10,
  );
  return merge([washer, head]);
}

/**
 * Cast boss under a screw or a plug, standing on the origin along +y: unit size 1 across
 * and 1 high, scaled per instance, with a sharp chamfer round its top face.
 */
export function bossGeometry(): BufferGeometry {
  return revolve(
    [
      [0.5, 0],
      [0.5, 0.6],
      [0.38, 1],
      [0, 1],
    ],
    'y',
    { segments: 16, crease: 30 },
  );
}

export interface RibSize {
  /** Out of the face. */
  height: number;
  /** Across the rib at its foot. */
  width: number;
  /** Across the flat top. */
  top: number;
  /** Chamfer between the sloped sides and the top; the foot sinks this deep. */
  bevel: number;
  /** Length over which the top slopes down to the face at each end. */
  runout: number;
  /** Height at the `to` end as a fraction of `height` (a rib tapering off), 1 by default. */
  tip?: number;
}

/**
 * Cast stiffening rib standing on a face, from `from` to `to` (both on the face), out
 * along `normal`: a trapezoid section — drafted sides, chamfers, a flat top — whose
 * height tapers from `height` to its `tip` and runs out into the face at both ends. Flat
 * shaded, so every facet catches its own crisp highlight; the foot sinks into the face.
 */
export function castRib(
  from: Vector3,
  to: Vector3,
  normal: Vector3,
  size: RibSize,
): BufferGeometry {
  const run = to.clone().sub(from);
  const length = run.length();
  const runout = Math.min(size.runout, length / 2.5);
  const x = run.normalize();
  const y = normal.clone().addScaledVector(x, -normal.dot(x)).normalize();
  const z = x.clone().cross(y);
  const foot = size.width / 2;
  const top = size.top / 2;
  const k = size.bevel;
  const point = (u: number, v: number, w: number): Vector3 =>
    from.clone().addScaledVector(x, u).addScaledVector(y, v).addScaledVector(z, w);
  const section = (u: number, h: number): Vector3[] => [
    point(u, -k, -foot),
    point(u, -k, foot),
    point(u, h - k, top + k),
    point(u, h, top),
    point(u, h, -top),
    point(u, h - k, -top - k),
  ];
  const tip = size.height * (size.tip ?? 1);
  const geometry = skin([
    section(0, 0),
    section(runout, size.height),
    section(length - runout, tip),
    section(length, 0),
  ]).toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

/** Superellipse outline centred on the origin (exponent 2 is an ellipse, larger is squarer). */
export function superellipseShape(
  halfWidth: number,
  halfHeight: number,
  exponent: number,
  segments: number = BIKE_DETAIL.circleSamples * 2,
): Shape {
  return new Shape(superellipsePoints(halfWidth, halfHeight, exponent, segments));
}

/** Points of a superellipse outline, counter-clockwise from +x, no closing duplicate. */
export function superellipsePoints(
  halfWidth: number,
  halfHeight: number,
  exponent: number,
  segments: number,
): Vector2[] {
  const points: Vector2[] = [];
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    points.push(
      new Vector2(
        halfWidth * Math.sign(cos) * Math.abs(cos) ** (2 / exponent),
        halfHeight * Math.sign(sin) * Math.abs(sin) ** (2 / exponent),
      ),
    );
  }
  return points;
}

/** Closed outline through `points` (counter-clockwise) with rounded corners. */
export function roundedPolygon(points: readonly Pair[], radius: number | readonly number[]): Shape {
  return new Shape(roundedOutline(points, radius));
}

/** Points of a closed polygon with every corner replaced by an arc of its radius. */
export function roundedOutline(
  points: readonly Pair[],
  radius: number | readonly number[],
): Vector2[] {
  const n = points.length;
  const radii = (i: number): number =>
    typeof radius === 'number' ? radius : (radius[((i % n) + n) % n] ?? 0);
  const outline: Vector2[] = [];
  for (let i = 0; i < n; i += 1) {
    const prev = at(points, (i - 1 + n) % n);
    const corner = at(points, i);
    const next = at(points, (i + 1) % n);
    const arc = filletProfile([prev, corner, next], radii(i));
    outline.push(...arc.slice(1, -1));
  }
  return outline;
}

/** Elliptic round of a plate edge: how far it reaches in from the wall and up the wall. */
export interface EdgeRound {
  inset: number;
  rise: number;
}

/**
 * Plate from a hull of circles in the x-z plane (shape y maps to -z, as in `plate`), from
 * y 0 up to `thickness`: each edge rounded onto its flat face by a quarter ellipse (`top`,
 * `bottom`) in `segments` steps, a straight wall between them. The outline and the
 * thickness are exact.
 */
export function roundedHullPlate(
  circles: readonly Circle[],
  thickness: number,
  top: EdgeRound,
  bottom: EdgeRound,
  segments: number,
  count: number,
): BufferGeometry {
  /* Both stacks start where the bottom round meets the wall; [inset, distance from there]. */
  const edge = ({ inset, rise }: EdgeRound, reach: number): Pair[] => {
    const profile: Pair[] = [[0, 0]];
    if (reach - rise > 1e-6) {
      profile.push([0, reach - rise]);
    }
    for (let k = 1; k <= segments; k += 1) {
      const angle = (k / segments) * (Math.PI / 2);
      profile.push([inset * (1 - Math.cos(angle)), reach - rise + rise * Math.sin(angle)]);
    }
    return profile;
  };
  /* Nothing in the profiles turns this much: the rounds stay smooth, while the crease path
     keeps every ring on the same rays from the centre, so the skin never twists. */
  const crease = 45;
  const geometry = merge([
    hullStack(circles, edge(top, thickness - bottom.rise), count, 1, crease),
    hullStack(circles, edge(bottom, bottom.rise), count, -1, crease),
  ]);
  /* Where the stacks meet, both run straight up the wall: each point there takes one level
     normal, the mean of the two stacks', so there is no seam in the gloss. */
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const joint = new Map<string, Vector2>();
  const key = (i: number): string =>
    [position.getX(i), position.getY(i)].map((value) => Math.round(value * 1e6) + 0).join();
  const onJoint = (i: number): boolean => Math.abs(position.getZ(i)) < 1e-7;
  for (let i = 0; i < position.count; i += 1) {
    if (onJoint(i)) {
      const level = new Vector2(normal.getX(i), normal.getY(i)).normalize();
      joint.set(key(i), level.add(joint.get(key(i)) ?? new Vector2()));
    }
  }
  for (let i = 0; i < position.count; i += 1) {
    const mean = onJoint(i) ? joint.get(key(i))?.clone().normalize() : undefined;
    if (mean !== undefined) {
      normal.setXYZ(i, mean.x, mean.y, 0);
    }
  }
  geometry.translate(0, 0, bottom.rise);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/** Closed loop with no segment longer than `step`. */
function densifyLoop(loop: readonly Vector2[], step: number): Vector2[] {
  const result: Vector2[] = [];
  loop.forEach((point, i) => {
    const next = at(loop, (i + 1) % loop.length);
    const steps = Math.max(1, Math.ceil(point.distanceTo(next) / step));
    for (let k = 0; k < steps; k += 1) {
      result.push(point.clone().lerp(next, k / steps));
    }
  });
  return result;
}

/**
 * Loops of a shape for panel building: the outline counter-clockwise and the holes
 * clockwise (the material always on the left), no repeated points, no segment longer than
 * `step`.
 */
function shapeLoops(shape: Shape, step: number): Vector2[][] {
  const { shape: outline, holes } = shape.extractPoints(BIKE_DETAIL.curveSegments);
  const tidy = (loop: readonly Vector2[], clockwise: boolean): Vector2[] => {
    const points: Vector2[] = [];
    for (const point of loop) {
      const last = points[points.length - 1];
      if (last === undefined || last.distanceTo(point) > 1e-6) {
        points.push(point.clone());
      }
    }
    while (points.length > 2 && at(points, 0).distanceTo(at(points, -1)) <= 1e-6) {
      points.pop();
    }
    if (ShapeUtils.isClockWise(points) !== clockwise) {
      points.reverse();
    }
    return densifyLoop(points, step);
  };
  return [tidy(outline, false), ...holes.map((hole) => tidy(hole, true))];
}

interface LoopMiter {
  /** Unit direction out of the material. */
  normal: Vector2;
  /** Distance along `normal` that moves a unit distance off both neighbouring edges. */
  scale: number;
}

/** Mitred directions out of the material at the points of a loop (material on its left). */
function loopMiters(loop: readonly Vector2[]): LoopMiter[] {
  const n = loop.length;
  const right = (d: Vector2): Vector2 => new Vector2(d.y, -d.x);
  return loop.map((point, i) => {
    const before = right(
      point
        .clone()
        .sub(at(loop, (i - 1 + n) % n))
        .normalize(),
    );
    const after = right(
      at(loop, (i + 1) % n)
        .clone()
        .sub(point)
        .normalize(),
    );
    const normal = before.clone().add(after);
    if (normal.lengthSq() < 1e-12) {
      normal.copy(after);
    }
    normal.normalize();
    return { normal, scale: 1 / Math.max(normal.dot(after), 0.5) };
  });
}

function insideLoop(point: Vector2, loop: readonly Vector2[]): boolean {
  let inside = false;
  loop.forEach((a, i) => {
    const b = at(loop, (i + 1) % loop.length);
    if (a.y > point.y !== b.y > point.y) {
      const crossX = a.x + ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y);
      if (point.x < crossX) {
        inside = !inside;
      }
    }
  });
  return inside;
}

function segmentDistance(point: Vector2, a: Vector2, b: Vector2): number {
  const ab = b.clone().sub(a);
  const t = clamp(point.clone().sub(a).dot(ab) / Math.max(ab.lengthSq(), 1e-18), 0, 1);
  return point.distanceTo(a.clone().addScaledVector(ab, t));
}

const orient = (a: Vector2, b: Vector2, c: Vector2): number =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** True when `d` lies inside the circle through the counter-clockwise triangle a, b, c. */
function inCircle(a: Vector2, b: Vector2, c: Vector2, d: Vector2): boolean {
  const ax = a.x - d.x;
  const ay = a.y - d.y;
  const bx = b.x - d.x;
  const by = b.y - d.y;
  const cx = c.x - d.x;
  const cy = c.y - d.y;
  const det =
    (ax * ax + ay * ay) * (bx * cy - cx * by) -
    (bx * bx + by * by) * (ax * cy - cx * ay) +
    (cx * cx + cy * cy) * (ax * by - bx * ay);
  return det > 1e-18;
}

type Triangle = [number, number, number];

/**
 * Flips interior edges until every triangle is Delaunay (Lawson): even, near-equilateral
 * triangles. Edges with one triangle (the loops) are never flipped, so the outline and the
 * holes are kept.
 */
function delaunayFlips(points: readonly Vector2[], triangles: Triangle[]): void {
  const n = points.length;
  const key = (a: number, b: number): number => a * n + b;
  const owner = new Map<number, number>();
  const register = (t: number): void => {
    const [a, b, c] = at(triangles, t);
    owner.set(key(a, b), t);
    owner.set(key(b, c), t);
    owner.set(key(c, a), t);
  };
  const third = ([p, q, r]: Triangle, a: number, b: number): number =>
    p !== a && p !== b ? p : q !== a && q !== b ? q : r;
  triangles.forEach((_, t) => {
    register(t);
  });
  const stack: [number, number][] = triangles.flatMap(([a, b, c]): [number, number][] => [
    [a, b],
    [b, c],
    [c, a],
  ]);
  let budget = triangles.length * 200;
  for (let edge = stack.pop(); edge !== undefined && budget > 0; edge = stack.pop()) {
    budget -= 1;
    const [a, b] = edge;
    const t = owner.get(key(a, b));
    const u = owner.get(key(b, a));
    if (t === undefined || u === undefined) {
      continue;
    }
    const c = third(at(triangles, t), a, b);
    const d = third(at(triangles, u), b, a);
    const pa = at(points, a);
    const pb = at(points, b);
    const pc = at(points, c);
    const pd = at(points, d);
    if (!inCircle(pa, pb, pc, pd) || orient(pa, pd, pc) <= 0 || orient(pd, pb, pc) <= 0) {
      continue;
    }
    owner.delete(key(a, b));
    owner.delete(key(b, a));
    triangles[t] = [a, d, c];
    triangles[u] = [d, b, c];
    register(t);
    register(u);
    stack.push([a, d], [d, b], [b, c], [c, a]);
  }
}

/**
 * Adds a point inside a triangulation: the triangle that holds it splits in three, or, when
 * the point lies on an edge (grid points often line up), both triangles on that edge split
 * in two, so no point ever sits on another triangle's edge (a crack once the face is bent).
 */
function insertPoint(points: readonly Vector2[], triangles: Triangle[], p: number): void {
  const point = at(points, p);
  for (let t = 0; t < triangles.length; t += 1) {
    const [a, b, c] = at(triangles, t);
    const corners = [a, b, c];
    const sides = corners.map((from, k) => {
      const to = at(corners, (k + 1) % 3);
      const length = at(points, from).distanceTo(at(points, to));
      const side = orient(at(points, from), at(points, to), point);
      return Math.abs(side) <= length * 1e-9 ? 0 : side;
    });
    if (sides.some((side) => side < 0)) {
      continue;
    }
    const edge = sides.indexOf(0);
    if (edge < 0) {
      triangles[t] = [a, b, p];
      triangles.push([b, c, p], [c, a, p]);
      return;
    }
    const from = at(corners, edge);
    const to = at(corners, (edge + 1) % 3);
    const tip = at(corners, (edge + 2) % 3);
    triangles[t] = [from, p, tip];
    triangles.push([p, to, tip]);
    const u = triangles.findIndex(
      ([q, r, s]) =>
        (q === to && r === from) || (r === to && s === from) || (s === to && q === from),
    );
    if (u >= 0) {
      const far = at(triangles, u).find((i) => i !== from && i !== to) ?? from;
      triangles[u] = [to, p, far];
      triangles.push([p, from, far]);
    }
    return;
  }
}

/** Points of a triangular grid of `step` over the box of an outline. */
function triangularGrid(outline: readonly Vector2[], step: number): Vector2[] {
  const box = new Box2().setFromPoints([...outline]);
  const rowStep = (step * Math.sqrt(3)) / 2;
  const grid: Vector2[] = [];
  const rows = Math.floor((box.max.y - box.min.y) / rowStep);
  for (let row = 0; row <= rows; row += 1) {
    const y = box.min.y + rowStep * (row + 0.5);
    for (let x = box.min.x + (row % 2 === 0 ? 0.5 : 1) * step; x < box.max.x; x += step) {
      grid.push(new Vector2(x, y));
    }
  }
  return grid;
}

/**
 * Triangulates the region inside the first loop and outside the others with extra points
 * inside (those of `lattice`, or of a triangular grid of `step`, that keep clear of the
 * loops), then makes the triangles Delaunay: a mesh that a smooth bend can follow without
 * facets. Earcut drops loop points that lie exactly on a
 * straight run; they are fanned back in, so the faces share every point of the edges. The
 * grid points are inserted one by one after that.
 * Returns the points (the loops first, in order) and counter-clockwise triangles.
 */
function denseTriangulation(
  loops: readonly Vector2[][],
  step: number,
  lattice?: readonly Vector2[],
): { points: Vector2[]; triangles: Triangle[] } {
  const outline = at(loops, 0);
  const holes = loops.slice(1);
  /* Rows of a given lattice may run closer to an edge: a rolled one needs them. */
  const clear = step * (lattice === undefined ? 0.5 : 0.3);
  const grid = (lattice ?? triangularGrid(outline, step)).filter(
    (point) =>
      insideLoop(point, outline) &&
      !holes.some((hole) => insideLoop(point, hole)) &&
      loops.every((loop) =>
        loop.every((a, i) => segmentDistance(point, a, at(loop, (i + 1) % loop.length)) > clear),
      ),
  );
  const points = [...loops.flat(), ...grid];
  const triangles = ShapeUtils.triangulateShape(
    outline.map((p) => p.clone()),
    holes.map((hole) => hole.map((p) => p.clone())),
  ).map(([a = 0, b = 0, c = 0]): Triangle => {
    const area = orient(at(points, a), at(points, b), at(points, c));
    return area >= 0 ? [a, b, c] : [a, c, b];
  });

  /* Fan the dropped loop points back into the triangle on each loop edge that skips them. */
  const used = new Set(triangles.flat());
  const n = points.length;
  const byEdge = new Map<number, number>();
  triangles.forEach(([a, b, c], t) => {
    byEdge.set(a * n + b, t);
    byEdge.set(b * n + c, t);
    byEdge.set(c * n + a, t);
  });
  let start = 0;
  for (const loop of loops) {
    const kept = loop.map((_, i) => start + i).filter((i) => used.has(i));
    kept.forEach((from, k) => {
      const to = at(kept, (k + 1) % kept.length);
      const t = byEdge.get(from * n + to);
      const skipped: number[] = [];
      for (let step = 1; step < loop.length; step += 1) {
        const i = start + ((from - start + step) % loop.length);
        if (i === to) {
          break;
        }
        skipped.push(i);
      }
      if (skipped.length === 0 || t === undefined) {
        return;
      }
      const tip = at(triangles, t).find((i) => i !== from && i !== to) ?? from;
      const chain = [from, ...skipped, to];
      triangles[t] = [at(chain, 0), at(chain, 1), tip];
      for (let i = 1; i < chain.length - 1; i += 1) {
        triangles.push([at(chain, i), at(chain, i + 1), tip]);
      }
    });
    start += loop.length;
  }
  for (let p = start; p < points.length; p += 1) {
    insertPoint(points, triangles, p);
  }
  delaunayFlips(points, triangles);
  return { points, triangles };
}

/**
 * Thin slab of a shape (with its holes) in the x-y plane, ±halfDepth about `centerZ`: flat
 * faces tessellated on a grid of `step` (so `wrap` can bend them smoothly) and every edge
 * rounded to `edgeRadius` (quarter rounds into a straight wall, `edgeSegments` steps each).
 * The outline is exact; normals are set, not computed. A `lattice` of points takes the place of
 * the even grid where the faces need rows and columns of their own (a tight bend).
 */
export function denseSlab(
  shape: Shape,
  halfDepth: number,
  edgeRadius: number,
  step: number,
  centerZ = 0,
  edgeSegments = 2,
  lattice?: readonly Vector2[],
): BufferGeometry {
  const radius = Math.min(Math.max(edgeRadius, 1e-5), halfDepth);
  const outlines = shapeLoops(shape, step);
  const miters = outlines.map(loopMiters);
  /* Each face stops where the round of the edge begins. */
  const faceLoops = outlines.map((loop, l) =>
    loop.map((point, i) => {
      const { normal, scale } = at(at(miters, l), i);
      return point.clone().addScaledVector(normal, -radius * scale);
    }),
  );
  const { points, triangles } = denseTriangulation(faceLoops, step, lattice);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vertex = (point: Vector3, normal: Vector3): void => {
    positions.push(point.x, point.y, point.z);
    normals.push(normal.x, normal.y, normal.z);
    uvs.push(point.x, point.y);
  };
  for (const side of [1, -1]) {
    const base = positions.length / 3;
    for (const p of points) {
      vertex(new Vector3(p.x, p.y, centerZ + side * halfDepth), new Vector3(0, 0, side));
    }
    for (const [a, b, c] of triangles) {
      indices.push(base + a, base + (side > 0 ? b : c), base + (side > 0 ? c : b));
    }
  }

  /* Edge profile from the front face round the edge to the back face: [angle, z centre]. */
  const profile: Pair[] = [];
  for (let k = edgeSegments; k >= 0; k -= 1) {
    profile.push([(k / edgeSegments) * (Math.PI / 2), halfDepth - radius]);
  }
  /* A round over the whole thickness has no wall: its two halves meet at one ring. */
  const wall = halfDepth - radius > 1e-7 ? 0 : 1;
  for (let k = wall; k <= edgeSegments; k += 1) {
    profile.push([-(k / edgeSegments) * (Math.PI / 2), radius - halfDepth]);
  }
  outlines.forEach((loop, l) => {
    const base = positions.length / 3;
    loop.forEach((point, i) => {
      const { normal, scale } = at(at(miters, l), i);
      for (const [angle, z] of profile) {
        const inset = radius * (1 - Math.cos(angle)) * scale;
        vertex(
          new Vector3(
            point.x - normal.x * inset,
            point.y - normal.y * inset,
            centerZ + z + radius * Math.sin(angle),
          ),
          new Vector3(
            normal.x * Math.cos(angle),
            normal.y * Math.cos(angle),
            Math.sin(angle),
          ).normalize(),
        );
      }
    });
    const rows = profile.length;
    loop.forEach((_, i) => {
      const a = base + i * rows;
      const b = base + ((i + 1) % loop.length) * rows;
      for (let k = 0; k < rows - 1; k += 1) {
        /* Along the loop (material on the left), front face to back face: outward. */
        indices.push(a + k, a + k + 1, b + k, b + k, a + k + 1, b + k + 1);
      }
    });
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

/** A smooth surface over the plane of a flat sheet: u to the right, v up, seen from outside. */
export type Surface = (u: number, v: number) => Vector3;

/** Point of a surface with its tangents along u and v and its outward unit normal. */
export interface SurfaceFrame {
  point: Vector3;
  du: Vector3;
  dv: Vector3;
  normal: Vector3;
}

export function surfaceFrame(surface: Surface, u: number, v: number): SurfaceFrame {
  const e = 1e-4;
  const du = surface(u + e, v)
    .sub(surface(u - e, v))
    .divideScalar(2 * e);
  const dv = surface(u, v + e)
    .sub(surface(u, v - e))
    .divideScalar(2 * e);
  return { point: surface(u, v), du, dv, normal: du.clone().cross(dv).normalize() };
}

/**
 * Bends a geometry built about the x-y plane over a surface: x and y of a vertex become u and
 * v, its z the height over the surface along the normal, times `depth(u, v)`. The normals turn
 * with the sheet: a face of normal +z ends up on the surface, a wall across it stays a wall.
 */
export function wrap(
  geometry: BufferGeometry,
  surface: Surface,
  depth: (u: number, v: number) => number = () => 1,
): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < position.count; i += 1) {
    const u = position.getX(i);
    const v = position.getY(i);
    const { point, du, dv, normal: out } = surfaceFrame(surface, u, v);
    const scale = depth(u, v);
    point.addScaledVector(out, position.getZ(i) * scale);
    position.setXYZ(i, point.x, point.y, point.z);
    /* Gradients of u, v and the height carry the normal over (the cotangent basis). */
    const across = dv.clone().cross(out);
    const up = out.clone().cross(du);
    const turned = across
      .multiplyScalar(normal.getX(i) / across.dot(du))
      .addScaledVector(up, normal.getY(i) / up.dot(dv))
      .addScaledVector(out, normal.getZ(i) / scale)
      .normalize();
    normal.setXYZ(i, turned.x, turned.y, turned.z);
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
