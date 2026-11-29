import { Shape, ShapeGeometry, Vector2, Vector3, type BufferGeometry } from 'three';
import type { FRAME_DIMENSIONS, TyreSpec } from '../../config/bike.ts';
import { merge, skin } from '../geometry.ts';
import { tyreSection } from '../tyre.ts';

export type FenderSpec = typeof FRAME_DIMENSIONS.rearFender | typeof FRAME_DIMENSIONS.frontFender;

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
