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
  degToRad,
  instanced,
  loft,
  mesh,
  placement,
  surfaceStrip,
  type Loft,
  type StripSample,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { rearFenderTop } from '../shared/fender.ts';

const d = SEAT_DIMENSIONS;

/** Fender top under a point of the seat frame (origin at the seat low point). */
function fenderUnder(x: number, z: number): number | null {
  const height = rearFenderTop(x + LAYOUT.seatLow.x, z);
  return height === null ? null : height - LAYOUT.seatLow.y;
}
const TOP = Math.PI / 2;

/**
 * Raised pad over the top of the loft: a (u, angle) patch pushed out along the surface
 * normal, easing to the surface at its border so it reads as a stuffed panel.
 */
function panelGeometry(body: Loft): BufferGeometry {
  const p = d.panel;
  const half = degToRad(p.halfAngleDeg);
  const [alongSteps, acrossSteps] = p.steps;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= alongSteps; i += 1) {
    const s = i / alongSteps;
    const u = p.from + (p.to - p.from) * s;
    for (let j = 0; j <= acrossSteps; j += 1) {
      const t = j / acrossSteps;
      const angle = TOP - half + 2 * half * t;
      const edge = Math.min(s, 1 - s, t, 1 - t) / p.edge;
      const lift = 0.0006 + p.height * Math.sin((Math.min(edge, 1) * Math.PI) / 2);
      const point = body.pointAt(u, angle).addScaledVector(body.normalAt(u, angle), lift);
      positions.push(point.x, point.y, point.z);
      uvs.push(point.x, point.z);
    }
  }
  const row = acrossSteps + 1;
  for (let i = 0; i < alongSteps; i += 1) {
    for (let j = 0; j < acrossSteps; j += 1) {
      const a = i * row + j;
      const b = a + row;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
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

/** Stitch transforms along a line of (u, angle) points, evenly spaced on the surface. */
function stitchLine(body: Loft, from: Vector2, to: Vector2): Matrix4[] {
  const st = d.stitch;
  const dense = Array.from({ length: 200 }, (_, k) => {
    const f = k / 199;
    const u = from.x + (to.x - from.x) * f;
    const angle = from.y + (to.y - from.y) * f;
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

/**
 * Low solo seat from the photo: leather cushion (procedural grain) with a raised centre
 * panel, piping along both top edges and black stitching round the panel (instanced). Its
 * pan is moulded to the rear fender, so the rear of the seat lies on the fender top.
 * Origin: the lowest point of the seat top (seat height).
 */
export function createSeat(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'seat';
  const body = loft(d.stations, {
    topExponent: d.topExponent,
    bottomExponent: d.bottomExponent,
    rest: { height: fenderUnder, blend: d.restBlend },
  });
  mesh('seat-cushion', body.geometry, materials.leather, group);
  mesh('seat-panel', panelGeometry(body), materials.leather, group);
  mesh('seat-welt-right', surfaceStrip(weltSamples(body, 1)), materials.leather, group);
  mesh('seat-welt-left', surfaceStrip(weltSamples(body, -1)), materials.leather, group);

  const p = d.panel;
  const offset = degToRad(p.halfAngleDeg + d.stitch.offsetDeg);
  const inset = 0.012;
  const corners = [
    new Vector2(p.from - inset, TOP - offset),
    new Vector2(p.to + inset, TOP - offset),
    new Vector2(p.to + inset, TOP + offset),
    new Vector2(p.from - inset, TOP + offset),
  ];
  const stitches = corners.flatMap((corner, i) =>
    stitchLine(body, corner, corners[(i + 1) % corners.length] ?? corner),
  );
  const stitch = new LatheGeometry(
    [new Vector2(0, -0.5), new Vector2(1, 0), new Vector2(0, 0.5)],
    5,
  );
  instanced('seat-stitches', stitch, materials.thread, stitches, group);
  return group;
}
