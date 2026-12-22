import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Vector2,
  Vector3,
  type Matrix4,
} from 'three';
import { SEAT_DIMENSIONS } from '../../config/bike.ts';
import {
  at,
  degToRad,
  instanced,
  loftSurface,
  merge,
  mesh,
  placement,
  shellBetween,
  surfaceStrip,
  type Loft,
  type StripSample,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { seatLoft } from '../shared/seat.ts';

const d = SEAT_DIMENSIONS;
const TOP = Math.PI / 2;

/** Point (length fraction, section angle) of the oval of the panel, `scale` times its size. */
function ovalAt(turn: number, scale: number): Vector2 {
  const p = d.panel;
  const e = 2 / p.exponent;
  const reach = (value: number): number => Math.sign(value) * Math.abs(value) ** e * scale;
  return new Vector2(
    p.middle + p.halfLength * reach(Math.cos(turn)),
    TOP + degToRad(p.halfAngleDeg) * reach(Math.sin(turn)),
  );
}

/**
 * Raised pad over the top of the loft: an oval (u, angle) patch pushed out along the surface
 * normal, easing to the surface at its border so it reads as a stuffed panel.
 */
function panelGeometry(body: Loft): BufferGeometry {
  const p = d.panel;
  const [outSteps, turnSteps] = p.steps;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= outSteps; i += 1) {
    const s = i / outSteps;
    const lift = 0.0006 + p.height * Math.sin((Math.min((1 - s) / p.edge, 1) * Math.PI) / 2);
    for (let j = 0; j < turnSteps; j += 1) {
      const { x: u, y: angle } = ovalAt((j / turnSteps) * Math.PI * 2, s);
      const point = body.pointAt(u, angle).addScaledVector(body.normalAt(u, angle), lift);
      positions.push(point.x, point.y, point.z);
      uvs.push(point.x, point.z);
      if (i > 0) {
        const next = (j + 1) % turnSteps;
        const [a, b] = [(i - 1) * turnSteps + j, (i - 1) * turnSteps + next];
        const [c, e] = [i * turnSteps + j, i * turnSteps + next];
        if (i > 1) {
          indices.push(a, b, c);
        }
        indices.push(b, e, c);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Piping along one top edge. */
function weltSamples(body: Loft, side: 1 | -1): StripSample[] {
  const w = d.welt;
  const angle = side > 0 ? degToRad(w.angleDeg) : Math.PI - degToRad(w.angleDeg);
  const samples: StripSample[] = [];
  for (let k = 0; k <= w.samples; k += 1) {
    const u = w.from + ((w.to - w.from) * k) / w.samples;
    const taper = Math.min(1, Math.min(k, w.samples - k) / 3);
    samples.push({
      point: body.pointAt(u, angle),
      normal: body.normalAt(u, angle),
      halfWidth: w.halfWidth * (0.4 + 0.6 * taper),
      height: w.height * (0.4 + 0.6 * taper),
    });
  }
  return samples;
}

/** Stitch transforms round the panel, evenly spaced on the surface. */
function stitchesRound(body: Loft): Matrix4[] {
  const st = d.stitch;
  const dense = Array.from({ length: 721 }, (_, k) => {
    const { x: u, y: angle } = ovalAt((k / 720) * Math.PI * 2, 1 + st.offset);
    return { point: body.pointAt(u, angle), normal: body.normalAt(u, angle) };
  });
  const result: Matrix4[] = [];
  let travelled = 0;
  let next = st.spacing / 2;
  for (let k = 1; k < dense.length; k += 1) {
    const a = dense[k - 1];
    const b = dense[k];
    if (a === undefined || b === undefined) {
      continue;
    }
    const step = a.point.distanceTo(b.point);
    while (travelled + step >= next) {
      const f = (next - travelled) / step;
      const position = a.point
        .clone()
        .lerp(b.point, f)
        .addScaledVector(a.normal, st.lift + st.radius * 0.5);
      const direction = b.point.clone().sub(a.point).normalize();
      result.push(placement(position, direction, new Vector3(st.radius, st.length, st.radius)));
      next += st.spacing;
    }
    travelled += step;
  }
  return result;
}

/** Painted hood from the nose of the seat up under the tail of the tank. */
function buildBridge(materials: BikeMaterials, group: Group): void {
  const b = d.bridge;
  const surface = loftSurface(b.stations, {
    topExponent: b.exponent,
    bottomExponent: b.exponent,
  });
  const outer: Vector3[][] = [];
  const inner: Vector3[][] = [];
  for (let i = 0; i <= b.rings; i += 1) {
    const u = i / b.rings;
    const angles = Array.from({ length: b.around + 1 }, (_, j) => (j / b.around) * Math.PI);
    const ring = angles.map((angle) => surface.pointAt(u, angle));
    outer.push(ring);
    inner.push(
      ring.map((point, j) =>
        point.clone().addScaledVector(surface.normalAt(u, at(angles, j)), -b.thickness),
      ),
    );
  }
  mesh('seat-bridge', shellBetween(outer, inner), materials.paint, group);
}

/**
 * Low solo seat from the photo: leather cushion (procedural grain) that rises in a round hump
 * astride the rear fender and runs out on it, with a raised oval panel, piping along both top
 * edges and black stitching round the panel (instanced). Its pan is moulded to the rear
 * fender. A painted bridge carries on from its nose up under the tank and covers the frame
 * tubes there. Origin: the lowest point of the seat top (seat height).
 */
export function createSeat(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'seat';
  const body = seatLoft();
  mesh('seat-cushion', body.geometry, materials.leather, group);
  mesh('seat-panel', panelGeometry(body), materials.leather, group);
  const welts = ([1, -1] as const).map((side) => surfaceStrip(weltSamples(body, side), 2, 7));
  mesh('seat-welts', merge(welts), materials.leather, group);

  const stitch = new LatheGeometry(
    [new Vector2(0, -0.5), new Vector2(1, 0), new Vector2(0, 0.5)],
    5,
  );
  instanced('seat-stitches', stitch, materials.thread, stitchesRound(body), group);
  buildBridge(materials, group);
  return group;
}
