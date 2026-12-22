import {
  Box3,
  Color,
  InstancedMesh,
  Matrix4,
  type Vector2,
  Vector3,
  type BufferGeometry,
  type Mesh,
  type Object3D,
} from 'three';
import { isMesh } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';
import { at, lengthFractions } from './geometry.ts';
import { baseTube, gripTube, handlebarSide, uprightTube } from './shared/handlebar.ts';

/** Token colours for tests (the app reads them from tokens.css). */
export const TEST_COLORS: SceneColors = {
  black: new Color(0x050505),
  graphite: new Color(0x1a1a1a),
  obsidian: new Color(0x080b10),
  obsidianGlow: new Color(0x111a23),
  studio: new Color(0xc5c7ca),
  studioGlow: new Color(0xdcddde),
  copper: new Color(0xb87333),
  copperLight: new Color(0xe0a070),
  text: new Color(0xf2f2f2),
  steel: new Color(0x8c9096),
  chromeDark: new Color(0x3c3f44),
  signalRed: new Color(0x8e0d0b),
};

/** Narrows to an instanced mesh with the default generics. */
function isInstanced(object: Object3D): object is InstancedMesh {
  return object instanceof InstancedMesh;
}

export function meshes(root: Object3D): Mesh[] {
  const found: Mesh[] = [];
  root.traverse((object) => {
    if (isMesh(object)) {
      found.push(object);
    }
  });
  return found;
}

export function worldBox(object: Object3D): Box3 {
  object.updateWorldMatrix(true, true);
  return new Box3().setFromObject(object);
}

/** Triangles drawn for one frame (instances counted). */
export function countTriangles(root: Object3D): number {
  let total = 0;
  root.traverse((object) => {
    if (isMesh(object)) {
      const { geometry } = object;
      const vertices = geometry.index?.count ?? geometry.getAttribute('position').count;
      const instances = isInstanced(object) ? object.count : 1;
      total += (vertices / 3) * instances;
    }
  });
  return total;
}

/** World boxes of every mesh under `root`, one box per instance of an instanced mesh. */
export function meshBoxes(root: Object3D): Box3[] {
  root.updateWorldMatrix(true, true);
  return meshes(root).flatMap((mesh) => {
    if (!isInstanced(mesh)) {
      return [new Box3().setFromObject(mesh)];
    }
    mesh.geometry.computeBoundingBox();
    const local = mesh.geometry.boundingBox ?? new Box3();
    const instance = new Matrix4();
    return Array.from({ length: mesh.count }, (_, index) => {
      mesh.getMatrixAt(index, instance);
      return local.clone().applyMatrix4(instance.premultiply(mesh.matrixWorld));
    });
  });
}

const volume = (box: Box3): number => {
  if (box.isEmpty()) {
    return 0;
  }
  const size = box.getSize(box.min.clone());
  return size.x * size.y * size.z;
};

/**
 * How much two objects interpenetrate, judged by their mesh boxes: the summed overlap of
 * mesh boxes over the smaller object's summed mesh-box volume (0 apart, 1 fully inside).
 */
export function overlapRatio(a: readonly Box3[], b: readonly Box3[]): number {
  let shared = 0;
  for (const boxA of a) {
    for (const boxB of b) {
      if (boxA.intersectsBox(boxB)) {
        shared += volume(boxA.clone().intersect(boxB));
      }
    }
  }
  const total = (boxes: readonly Box3[]): number =>
    boxes.reduce((sum, box) => sum + volume(box), 0);
  const smaller = Math.min(total(a), total(b));
  return smaller > 0 ? shared / smaller : 0;
}

/** Key of a vertex position, welded to 1 µm. */
function positionKey(geometry: BufferGeometry, index: number): string {
  const position = geometry.getAttribute('position');
  return [position.getX(index), position.getY(index), position.getZ(index)]
    .map((value) => Math.round(value * 1e6))
    .join();
}

/**
 * Edges not shared by exactly two triangles, with coincident vertices welded: 0 for a
 * closed skin; a crack (a point on another triangle's edge) or a hole shows up here.
 */
export function openEdges(geometry: BufferGeometry): number {
  const count = geometry.index?.count ?? geometry.getAttribute('position').count;
  const corner = (k: number): string => positionKey(geometry, geometry.index?.getX(k) ?? k);
  const uses = new Map<string, number>();
  for (let t = 0; t < count; t += 3) {
    const keys = [corner(t), corner(t + 1), corner(t + 2)];
    keys.forEach((a, k) => {
      const b = keys[(k + 1) % 3] ?? a;
      if (a !== b) {
        const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
        uses.set(edge, (uses.get(edge) ?? 0) + 1);
      }
    });
  }
  return [...uses.values()].filter((n) => n !== 2).length;
}

/** Positions that carry more than one distinct normal: the crisp edges of a mesh. */
export function splitNormals(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const first = new Map<string, string>();
  const split = new Set<string>();
  for (let i = 0; i < position.count; i += 1) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((value) => value.toFixed(5))
      .join();
    /* Hundredths, with -0 read as 0. */
    const direction = [normal.getX(i), normal.getY(i), normal.getZ(i)]
      .map((value) => Math.round(value * 100) + 0)
      .join();
    const seen = first.get(key);
    if (seen === undefined) {
      first.set(key, direction);
    } else if (seen !== direction) {
      split.add(key);
    }
  }
  return split.size;
}

/** Distance of a point from a polyline. */
export function pathDistance(point: Vector2, path: readonly Vector2[]): number {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    if (a === undefined || b === undefined) {
      continue;
    }
    const along = b.clone().sub(a);
    const t = Math.min(Math.max(point.clone().sub(a).dot(along) / along.lengthSq(), 0), 1);
    nearest = Math.min(nearest, point.distanceTo(a.clone().addScaledVector(along, t)));
  }
  return nearest;
}

/** Which way the triangles of a geometry face, summed over its surface: see facing. */
export interface Facing {
  /** Share of the area wound against the vertex normals. */
  against: number;
  /** Signed volume about the centre of the box: below 0 the surface faces inwards. */
  volume: number;
  /** Sum of the triangles' area vectors: the way an open sheet faces. */
  toward: Vector3;
}

export function facing(geometry: BufferGeometry): Facing {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const count = geometry.index?.count ?? position.count;
  const centre = new Box3().setFromArray(position.array).getCenter(new Vector3());
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const [a, b, c] = corners;
  const ab = new Vector3();
  const face = new Vector3();
  const outward = new Vector3();
  const each = new Vector3();
  const toward = new Vector3();
  let area = 0;
  let against = 0;
  let volume = 0;
  for (let t = 0; t < count; t += 3) {
    outward.set(0, 0, 0);
    corners.forEach((corner, k) => {
      const i = geometry.index?.getX(t + k) ?? t + k;
      corner.fromBufferAttribute(position, i).sub(centre);
      outward.add(each.fromBufferAttribute(normal, i));
    });
    /* Half the cross product of two sides: as long as the triangle is large. */
    face.crossVectors(ab.subVectors(b, a), each.subVectors(c, a)).multiplyScalar(0.5);
    const size = face.length();
    area += size;
    against += face.dot(outward) < 0 ? size : 0;
    volume += face.dot(a) / 3;
    toward.add(face);
  }
  return { against: against / area, volume, toward };
}

/**
 * The part of a mesh's area that may be wound against its smooth normals: slivers in tight
 * bends, and the folds in the flat middle of the air cleaner's cover and plate (10 %), which
 * lie under faces that are drawn. A part built inside out has more than half its area so.
 */
const FOLDED = 0.2;

/**
 * What draws a mesh inside out, or null. Materials are one-sided, so such a part shows the
 * inside of its far wall with the normals turned away from the camera, and a black lacquer
 * reads as an even grey. three.js turns the faces of a mirrored mesh back, but not those of a
 * mirrored instance.
 */
export function insideOut(mesh: Mesh): string | null {
  const { against, volume } = facing(mesh.geometry);
  if (against > FOLDED) {
    return `${(against * 100).toFixed(0)} % of the area is wound against the normals`;
  }
  if (volume < 0) {
    return 'the whole surface faces inwards';
  }
  if (isInstanced(mesh)) {
    const instance = new Matrix4();
    for (let index = 0; index < mesh.count; index += 1) {
      mesh.getMatrixAt(index, instance);
      if (instance.determinant() < 0) {
        return `instance ${String(index)} is mirrored`;
      }
    }
  }
  return null;
}

/** How the belt's teeth sit on the rear pulley: see beltSeats. */
export interface BeltSeats {
  /** Corners of the pulley's groove roots round one turn: two per groove. */
  rootCorners: number;
  /**
   * One per belt tooth on the wrap: the angle of its centre about the axle from the middle
   * of the root it lies over, and that root's angular width (radians).
   */
  teeth: { offset: number; width: number }[];
}

/**
 * Where the belt's teeth sit on the rear pulley, in the belt module's frame (bike space).
 * The groove roots come from the pulley mesh itself, as it is turned: the vertices of its
 * side wall at the root radius, two corners per groove. The teeth on the wrap are the ones
 * nearest the axle, within a micron: off the wrap, on the straight runs, they stand
 * farther out.
 */
export function beltSeats(beltDrive: Object3D, axle: Vector3, root: number): BeltSeats {
  const pulley = beltDrive.getObjectByName('wheel-rear-pulley');
  const teeth = beltDrive.getObjectByName('engine-belt-teeth');
  if (pulley === undefined || !isMesh(pulley) || teeth === undefined || !isInstanced(teeth)) {
    throw new Error('the belt drive has no pulley or no teeth');
  }
  const turn = Math.PI * 2;
  const about = (point: Vector3): number =>
    ((Math.atan2(point.y - axle.y, point.x - axle.x) % turn) + turn) % turn;
  pulley.updateMatrix();
  const position = pulley.geometry.getAttribute('position');
  const vertex = new Vector3();
  const found: number[] = [];
  for (let i = 0; i < position.count; i += 1) {
    vertex.fromBufferAttribute(position, i);
    if (Math.abs(Math.hypot(vertex.x, vertex.y) - root) < 1e-6) {
      found.push(about(vertex.applyMatrix4(pulley.matrix)));
    }
  }
  found.sort((a, b) => a - b);
  /* One angle per corner: the side wall repeats each, and a corner on 0 may read as a turn. */
  const corners = found.filter(
    (angle, i) =>
      (i === 0 || angle - (found[i - 1] ?? 0) > 1e-6) && angle - (found[0] ?? 0) < turn - 1e-6,
  );
  const first = corners[0];
  const last = corners.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error('the pulley has no root corners');
  }

  teeth.updateMatrix();
  const matrix = new Matrix4();
  const centres = Array.from({ length: teeth.count }, (_, index) => {
    teeth.getMatrixAt(index, matrix);
    return new Vector3().setFromMatrixPosition(matrix).applyMatrix4(teeth.matrix);
  });
  const distance = (point: Vector3): number => Math.hypot(point.x - axle.x, point.y - axle.y);
  const nearest = Math.min(...centres.map(distance));
  const seats = centres
    .filter((centre) => distance(centre) < nearest + 1e-6)
    .map((centre) => {
      const angle = about(centre);
      const below = corners.findLast((corner) => corner <= angle) ?? last - turn;
      const above = corners.find((corner) => corner > angle) ?? first + turn;
      const width = above - below;
      return { offset: angle - below - width / 2, width };
    });
  return { rootCorners: corners.length, teeth: seats };
}

/** Clearances from the bar are measured up to this far, metres. */
const FAR = 0.3;

/**
 * Clearance of points (handlebar frame) from the outside of the bar, built from the axes and
 * radii of its tubes: negative inside the tube. The tubes end flat inside the grips. Clearances
 * over FAR are not measured: they read as FAR.
 */
export function barClearance(): (point: Vector3) => number {
  const sides = [handlebarSide(1), handlebarSide(-1)];
  const grips = sides.map(gripTube);
  const tubes = [baseTube(), ...sides.map(uprightTube), ...grips].map((tube) => {
    const fractions = lengthFractions(tube.path);
    const segments = tube.path.slice(1).map((to, i) => ({
      from: at(tube.path, i),
      step: to.clone().sub(at(tube.path, i)),
      radii: [tube.radius(at(fractions, i)), tube.radius(at(fractions, i + 1))] as const,
    }));
    const box = new Box3().setFromPoints(tube.path).expandByScalar(tube.radius(0));
    return { segments, open: grips.includes(tube), box };
  });
  const offset = new Vector3();
  return (point) => {
    let nearest = FAR;
    for (const { segments, open, box } of tubes) {
      if (box.distanceToPoint(point) >= nearest) {
        continue;
      }
      const along = segments.map(
        ({ from, step }) => offset.subVectors(point, from).dot(step) / step.lengthSq(),
      );
      segments.forEach(({ from, step, radii }, i) => {
        const share = at(along, i);
        /* Beyond an inner joint the neighbouring segment answers for the point. */
        const next = along[i + 1];
        const previous = i > 0 ? along[i - 1] : undefined;
        if ((share > 1 && (next ?? -1) >= 0) || (share < 0 && (previous ?? 2) <= 1)) {
          return;
        }
        const t = Math.min(Math.max(share, 0), 1);
        const radius = radii[0] + (radii[1] - radii[0]) * t;
        offset.subVectors(point, from);
        if (open && share > 1 && next === undefined) {
          const across = offset.addScaledVector(step, -share).length();
          const beyond = (share - 1) * step.length();
          nearest = Math.min(nearest, Math.hypot(beyond, Math.max(across - radius, 0)));
        } else {
          nearest = Math.min(nearest, offset.addScaledVector(step, -t).length() - radius);
        }
      });
    }
    return nearest;
  };
}

/** The smallest of many values (Math.min runs out of arguments on a whole surface). */
export const smallest = (values: readonly number[]): number =>
  values.reduce((least, value) => Math.min(least, value), Infinity);

/**
 * Points spread over the surface of a mesh (each instance of it), world space: its vertices, and
 * a lattice over the triangles longer than `step`.
 */
export function surfacePoints(mesh: Mesh, step: number): Vector3[] {
  mesh.updateWorldMatrix(true, false);
  const position = mesh.geometry.getAttribute('position');
  const { index } = mesh.geometry;
  const matrices = isInstanced(mesh)
    ? Array.from({ length: mesh.count }, (_, k) => {
        const matrix = new Matrix4();
        mesh.getMatrixAt(k, matrix);
        return matrix.premultiply(mesh.matrixWorld);
      })
    : [mesh.matrixWorld];
  const points: Vector3[] = [];
  for (const matrix of matrices) {
    const world = Array.from({ length: position.count }, (_, k) =>
      new Vector3().fromBufferAttribute(position, k).applyMatrix4(matrix),
    );
    for (const vertex of world) {
      points.push(vertex);
    }
    const count = index?.count ?? position.count;
    for (let t = 0; t < count; t += 3) {
      const a = at(world, index?.getX(t) ?? t);
      const b = at(world, index?.getX(t + 1) ?? t + 1);
      const c = at(world, index?.getX(t + 2) ?? t + 2);
      const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      const n = Math.max(1, Math.ceil(longest / step));
      if (n === 1) {
        continue;
      }
      for (let i = 0; i <= n; i += 1) {
        for (let j = 0; j <= n - i; j += 1) {
          points.push(
            a
              .clone()
              .multiplyScalar((n - i - j) / n)
              .addScaledVector(b, i / n)
              .addScaledVector(c, j / n),
          );
        }
      }
    }
  }
  return points;
}
