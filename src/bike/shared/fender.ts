import { Shape, ShapeGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import { FRAME_DIMENSIONS, TYRES, type Pair, type TyreSpec } from '../../config/bike.ts';
import { degToRad, merge, roundedOutline, skin } from '../geometry.ts';
import { LAYOUT, tyreSize } from '../layout.ts';
import { tyreSection } from '../tyre.ts';

export type FenderSpec = typeof FRAME_DIMENSIONS.frontFender;

/**
 * Closed fender section [radius, z]: the tyre section offset outwards by the gap (inner
 * face) and by gap + thickness (outer face), cut `drop` below the crown.
 */
function fenderSection(spec: FenderSpec, tyre: TyreSpec): Vector2[] {
  const { points } = tyreSection(tyre);
  const crown = Math.max(...points.map((p) => p.x));
  const offsetLine = (distance: number): Vector2[] =>
    points
      .map((point, i) => {
        const prev = points[Math.max(i - 1, 0)] ?? point;
        const next = points[Math.min(i + 1, points.length - 1)] ?? point;
        const tangent = next.clone().sub(prev).normalize();
        /* Outward normal of a profile running left to right over the crown. */
        const normal = new Vector2(tangent.y, -tangent.x);
        return point.clone().addScaledVector(normal, distance);
      })
      .filter((point) => point.x >= crown - spec.drop)
      .filter((_, i, list) => i % 2 === 0 || i === list.length - 1);
  const outer = offsetLine(spec.gap + spec.thickness);
  const inner = offsetLine(spec.gap).reverse();
  return [...outer, ...inner];
}

/**
 * Fender shell: the closed section swept around the axle over the arc, with a kicked-up
 * tail and flat end caps. Built in axle space (z across the wheel).
 */
export function fenderGeometry(spec: FenderSpec, tyre: TyreSpec): BufferGeometry {
  const section = fenderSection(spec, tyre);
  const kickFrom = spec.toDeg - spec.kickDeg;
  const radiusAt = (deg: number): number => {
    const t = Math.min(Math.max((deg - kickFrom) / spec.kickDeg, 0), 1);
    return spec.kick * t * t * (3 - 2 * t);
  };
  const place = (point: Vector2, deg: number): Vector3 => {
    const angle = (deg * Math.PI) / 180;
    const r = point.x + radiusAt(deg);
    return new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, point.y);
  };
  const rings: Vector3[][] = [];
  for (let k = 0; k <= spec.steps; k += 1) {
    const deg = spec.fromDeg + ((spec.toDeg - spec.fromDeg) * k) / spec.steps;
    rings.push(section.map((point) => place(point, deg)));
  }
  const shell = skin(rings);

  const caps = [spec.fromDeg, spec.toDeg].map((deg, index) => {
    const cap = new ShapeGeometry(new Shape(section));
    const position = cap.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      const p = place(new Vector2(position.getX(i), position.getY(i)), deg);
      position.setXYZ(i, p.x, p.y, p.z);
    }
    if (index === 0) {
      cap.setIndex([...(cap.index?.array ?? [])].reverse());
    }
    cap.deleteAttribute('normal');
    cap.computeVertexNormals();
    return cap;
  });
  const merged = merge([shell, ...caps]);
  merged.computeVertexNormals();
  return merged;
}

/* ------------------------------------------------------------------------------------------
 * Rear fender: its own box section (see FRAME_DIMENSIONS.rearFender).
 * ---------------------------------------------------------------------------------------- */

const rear = FRAME_DIMENSIONS.rearFender;
/** Radius of the inner face over the crown centre. */
const crownInner = tyreSize(TYRES.rear).outerRadius + rear.crownGap;
const crownOuter = crownInner + rear.thickness;

const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
};

/** Extra radius of the kicked-up tail at an angle round the axle, degrees. */
function rearKick(deg: number): number {
  return rear.kick * smoothstep(rear.toDeg - rear.kickDeg, rear.toDeg, deg);
}

/** Outer crown radius at an offset across the wheel (gentle arch, no kick). */
function crownRadius(z: number): number {
  const across = Math.min(Math.abs(z) / rear.halfWidth, 1);
  return crownOuter - rear.drop * across * across;
}

/**
 * Closed rear fender section [z, radius]: outer face from the left bead over the crown to
 * the right bead, then the inner face back. Corners are filleted: crisp shoulders, the
 * rolled bead along each lower edge.
 */
function rearSection(): Vector2[] {
  const hw = rear.halfWidth;
  const t = rear.thickness;
  const bottom = crownInner - rear.side;
  const { width: bw, height: bh } = rear.bead;
  const edge = hw - rear.lean;
  /* Right half: outer crown from the centre, shoulder, side, bead, inner face back. */
  const outerCrown: Pair[] = [];
  const innerCrown: Pair[] = [];
  for (let k = 0; k <= rear.crownSamples; k += 1) {
    const z = (hw * k) / rear.crownSamples;
    outerCrown.push([z, crownRadius(z)]);
    const zi = ((hw - t) * (rear.crownSamples - k)) / rear.crownSamples;
    innerCrown.push([zi, crownRadius(zi) - t]);
  }
  const right: Pair[] = [
    ...outerCrown,
    [edge, bottom + bh],
    [edge + bw, bottom + bh * 0.45],
    [edge + bw, bottom],
    [edge - t, bottom],
    ...innerCrown,
  ];
  const radii: number[] = right.map(() => 0);
  const shoulder = rear.crownSamples;
  radii[shoulder] = rear.shoulderRadius;
  radii[shoulder + 1] = bh * 0.35;
  radii[shoulder + 2] = bw * 0.5;
  radii[shoulder + 3] = bw * 0.45;
  radii[shoulder + 4] = t * 0.45;
  radii[shoulder + 5] = rear.shoulderRadius - t;
  /* Whole loop: left half mirrored (reverse order keeps the winding), then the right. */
  const left = right.map(([z, r]): Pair => [-z, r]).reverse();
  const leftRadii = [...radii].reverse();
  /* Drop the duplicated centre points where the halves meet. */
  const loop: Pair[] = [...left.slice(0, -1), ...right.slice(0, -1)];
  const loopRadii = [...leftRadii.slice(0, -1), ...radii.slice(0, -1)];
  /* Start at the left bead so the loop runs outer face first, as the front fender does. */
  return roundedOutline(loop, loopRadii).map((p) => new Vector2(p.x, p.y));
}

/** The section at an angle round the axle: the skirts get shallower towards the tail. */
function rearSectionAt(base: readonly Vector2[], deg: number): Vector2[] {
  const rise = rear.side * rear.tailTaper * smoothstep(rear.toDeg - rear.kickDeg, rear.toDeg, deg);
  const top = crownOuter - rear.drop - rear.shoulderRadius;
  const span = top - (crownInner - rear.side);
  return base.map((p) => {
    const below = Math.min(Math.max((top - p.y) / span, 0), 1);
    return new Vector2(p.x, p.y + rise * below);
  });
}

/**
 * Rear fender shell in axle space (z across the wheel): the box section swept round the
 * axle over the arc with the kicked-up tail, flat end caps.
 */
export function rearFenderGeometry(): BufferGeometry {
  const base = rearSection();
  const place = (point: Vector2, deg: number): Vector3 => {
    const angle = degToRad(deg);
    const r = point.y + rearKick(deg);
    return new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, point.x);
  };
  const rings: Vector3[][] = [];
  for (let k = 0; k <= rear.steps; k += 1) {
    const deg = rear.fromDeg + ((rear.toDeg - rear.fromDeg) * k) / rear.steps;
    rings.push(rearSectionAt(base, deg).map((p) => place(p, deg)));
  }
  const shell = skin(rings);
  const caps = [rear.fromDeg, rear.toDeg].map((deg, index) => {
    const section = rearSectionAt(base, deg);
    const cap = new ShapeGeometry(new Shape(section));
    const position = cap.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) {
      const p = place(new Vector2(position.getX(i), position.getY(i)), deg);
      position.setXYZ(i, p.x, p.y, p.z);
    }
    if (index === 0) {
      cap.setIndex([...(cap.index?.array ?? [])].reverse());
    }
    cap.deleteAttribute('normal');
    cap.computeVertexNormals();
    return cap;
  });
  return merge([shell, ...caps]);
}

/**
 * Height (bike space) of the rear fender's outer top face over the point (x, z), or null
 * where the fender is not under it. The seat pan is moulded to this surface.
 */
export function rearFenderTop(x: number, z: number): number | null {
  const axle = LAYOUT.rearAxle;
  const across = Math.min(Math.abs(z), rear.halfWidth - rear.shoulderRadius);
  const radius = crownRadius(across);
  const dx = x - axle.x;
  if (Math.abs(dx) >= radius) {
    return null;
  }
  const dy = Math.sqrt(radius * radius - dx * dx);
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg < rear.fromDeg || deg > rear.toDeg - rear.kickDeg) {
    return null;
  }
  return axle.y + dy;
}
