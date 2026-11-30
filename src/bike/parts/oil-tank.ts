import {
  BoxGeometry,
  Group,
  Path,
  Shape,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Matrix4,
} from 'three';
import { OIL_TANK_DIMENSIONS, type Pair } from '../../config/bike.ts';
import { bandClampGeometry, fittingGeometry, hose, type HoseParts } from '../shared/clamp.ts';
import {
  alignY,
  at,
  densify,
  extrude,
  instanced,
  mesh,
  outlineStack,
  placement,
  revolve,
  roundedOutline,
  roundedPolygon,
  sideSlab,
  sweep,
  vec,
  washerBoltGeometry,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const d = OIL_TANK_DIMENSIONS;
const c = d.panel;

/** Convex counter-clockwise polygon moved in by `inset` (each edge offset along its normal). */
function offsetPolygon(points: readonly Pair[], inset: number): Pair[] {
  const n = points.length;
  const lines = points.map((point, i) => {
    const a = new Vector2(...point);
    const b = new Vector2(...at(points, (i + 1) % n));
    const along = b.clone().sub(a).normalize();
    const inward = new Vector2(-along.y, along.x);
    return { origin: a.addScaledVector(inward, inset), along };
  });
  return lines.map((line, i) => {
    const prev = at(lines, (i - 1 + n) % n);
    /* Intersection of the previous offset edge with this one. */
    const cross = prev.along.x * line.along.y - prev.along.y * line.along.x;
    const delta = line.origin.clone().sub(prev.origin);
    const t = (delta.x * line.along.y - delta.y * line.along.x) / cross;
    const point = prev.origin.clone().addScaledVector(prev.along, t);
    return [point.x, point.y] as const;
  });
}

/** Outline of the polygon taken in by `inset`, its corners rounded, at `count` points. */
function insetRing(
  points: readonly Pair[],
  corners: readonly number[],
  inset: number,
  count: number,
): Vector2[] {
  const radii = corners.map((radius) => Math.max(radius - inset, 0.0015));
  const outline = roundedOutline(offsetPolygon(points, inset), radii);
  return new Shape(outline).getSpacedPoints(count).slice(0, count);
}

/** Height of the cover shell at a distance `inset` in from its edge. */
function shellHeight(inset: number): number {
  for (let i = 1; i < c.shell.length; i += 1) {
    const [i0, z0] = at(c.shell, i - 1);
    const [i1, z1] = at(c.shell, i);
    if (inset <= i1) {
      return i1 > i0 ? z0 + ((z1 - z0) * (inset - i0)) / (i1 - i0) : z1;
    }
  }
  return at(c.shell, -1)[1];
}

/** Distance from a point inside the cover outline to its nearest edge. */
function insetOf(x: number, y: number): number {
  const p = new Vector2(x, y);
  return Math.min(
    ...c.outline.map((point, i) => {
      const a = new Vector2(...point);
      const b = new Vector2(...at(c.outline, (i + 1) % c.outline.length));
      const run = b.clone().sub(a);
      const t = Math.min(Math.max(p.clone().sub(a).dot(run) / run.lengthSq(), 0), 1);
      return a.addScaledVector(run, t).distanceTo(p);
    }),
  );
}

/** Domed cover shell (facing +z) from rings of the outline taken in by the section insets. */
function shellGeometry(): BufferGeometry {
  const rings = c.shell.map(([inset]) => insetRing(c.outline, c.corners, inset, c.ringPoints));
  return outlineStack(
    rings,
    c.shell.map(([, height]) => height),
  );
}

/** Flat ring round an outline: the outline grown by `width` minus the outline itself. */
function frameShape(outline: readonly Vector2[], width: number): Shape {
  const center = outline.reduce((sum, p) => sum.add(p), new Vector2()).divideScalar(outline.length);
  const shape = new Shape(
    outline.map((p) => {
      const out = p.clone().sub(center);
      return p.clone().addScaledVector(out.normalize(), width);
    }),
  );
  shape.holes.push(new Path([...outline].reverse()));
  return shape;
}

/** Vertical extent of a closed outline at `x` (min and max y of its crossings). */
function spanAt(outline: readonly Vector2[], x: number): [number, number] | null {
  const ys: number[] = [];
  outline.forEach((a, i) => {
    const b = at(outline, (i + 1) % outline.length);
    if ((a.x - x) * (b.x - x) <= 0 && a.x !== b.x) {
      ys.push(a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
    }
  });
  return ys.length >= 2 ? [Math.min(...ys), Math.max(...ys)] : null;
}

/**
 * Builds the right-hand side cover in its own group: shell, crease, grille window with
 * slats and bezel, copper bar. Base of the cover at z 0, facing +z; the caller places the
 * group and mirrors it for the left side.
 */
function sideCover(materials: BikeMaterials): Group {
  const cover = new Group();
  cover.name = 'oil-tank-cover';
  mesh('oil-tank-panel', shellGeometry(), materials.paint, cover);

  /* Crease along the top edge, parallel to it on the dome. */
  const top = offsetPolygon(c.outline, c.crease.inset);
  const creaseFrom = new Vector3(...at(top, 3), 0);
  const creaseTo = new Vector3(...at(top, 4), 0);
  const run = creaseTo.clone().sub(creaseFrom);
  const trim = c.crease.trim / run.length();
  const creaseZ = shellHeight(c.crease.inset) + c.crease.height * 0.2;
  mesh(
    'oil-tank-crease',
    sweep(
      densify(
        [
          creaseFrom.clone().addScaledVector(run, trim).setZ(creaseZ),
          creaseFrom
            .clone()
            .addScaledVector(run, 1 - trim)
            .setZ(creaseZ),
        ],
        0.01,
      ),
      {
        radius: c.crease.halfWidth,
        radiusB: c.crease.height,
        normalHint: new Vector3(0, 1, 0),
        radial: 12,
        caps: true,
      },
    ),
    materials.paint,
    cover,
  );

  /* Grille window: dark back plate, bezel frame and vertical slats. */
  const w = c.window;
  const windowOutline = roundedOutline(w.outline, w.corners);
  const faceZ = shellHeight(0.035);
  const plate = extrude(new Shape(windowOutline), w.plate, 0);
  plate.translate(0, 0, faceZ - w.plate * 0.4);
  const bezel = extrude(frameShape(windowOutline, w.bezel.width), w.bezel.height, w.bezel.bevel);
  bezel.translate(0, 0, faceZ - w.bezel.height * 0.35);
  mesh('oil-tank-window', plate, materials.matte, cover);
  mesh('oil-tank-window-bezel', bezel, materials.steel, cover);
  const xs = windowOutline.map((p) => p.x);
  const minX = Math.min(...xs) + w.slats.margin + w.slats.width;
  const maxX = Math.max(...xs) - w.slats.margin - w.slats.width;
  const slatBase = faceZ - w.plate * 0.4 + w.plate;
  const slats: Matrix4[] = [];
  for (let x = minX; x <= maxX; x += w.slats.pitch) {
    const span = spanAt(windowOutline, x);
    if (span === null || span[1] - span[0] < w.slats.margin * 4) {
      continue;
    }
    const height = span[1] - span[0] - w.slats.margin * 2;
    slats.push(
      placement(
        new Vector3(x, (span[0] + span[1]) / 2, slatBase),
        new Vector3(0, 0, 1),
        new Vector3(w.slats.width, w.slats.height, height),
      ),
    );
  }
  /* Unit slat: 1 wide (x), standing 1 out of the plate (+y), 1 long across (z). */
  const slat = new BoxGeometry(1, 1, 1);
  slat.translate(0, 0.5, 0);
  instanced('oil-tank-slats', slat, materials.steel, slats, cover);

  /* Tapered copper bar along the bottom edge. */
  const s = c.stripe;
  const bottomY = (x: number): number => {
    const [a, b] = [at(c.outline, 0), at(c.outline, 1)];
    return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  };
  const barPath = densify(
    [s.from, s.to].map((x) => {
      const y = bottomY(x) + s.rise;
      return new Vector3(x, y, shellHeight(insetOf(x, y)) + s.thickness * 0.4);
    }),
    0.01,
  );
  mesh(
    'oil-tank-stripe',
    sweep(barPath, {
      radius: (t) => s.halfHeight * Math.min(1, (1 - t) * 6 + 0.12),
      radiusB: s.thickness,
      normalHint: new Vector3(0, 1, 0),
      radial: 12,
      caps: true,
    }),
    materials.copper,
    cover,
  );
  return cover;
}

/**
 * Horseshoe oil tank under the seat (dry-sump lubrication). Its side covers are the gloss
 * panels seen in the photo behind the engine: a domed wedge with a crisp chamfered edge on
 * a gasket, a crease along the top, a framed grille window with vertical slats, a tapered
 * copper bar along the bottom and screws with washers. Behind each cover a lobe of the
 * tank; the bridge round the back of the shock, the filler neck with its dipstick cap and
 * the feed and return hoses down to the engine, with fittings and clamps at both ends.
 * Bike space.
 */
export function createOilTank(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'oil-tank';

  const g = d.gasket;
  const lobe = sideSlab(
    roundedPolygon(offsetPolygon(c.outline, d.lobe.inset), c.corners),
    d.lobe.halfDepth,
    d.lobe.bevel,
  );
  const gasket = sideSlab(
    roundedPolygon(offsetPolygon(c.outline, -g.proud), c.corners),
    g.thickness / 2,
  );
  const bolts: Matrix4[] = [];
  for (const side of [1, -1]) {
    const seal = mesh('oil-tank-gasket', gasket, materials.matte, group);
    seal.position.z = side * (c.z + g.thickness / 2);
    const body = mesh('oil-tank-lobe', lobe, materials.gloss, group);
    body.position.z = side * (c.z - d.lobe.halfDepth);
    const cover = sideCover(materials);
    cover.position.z = side * (c.z + g.thickness);
    cover.scale.z = side;
    group.add(cover);
    for (const [x, y] of c.bolts) {
      bolts.push(
        placement(
          new Vector3(x, y, side * (c.z + g.thickness + shellHeight(insetOf(x, y)))),
          new Vector3(0, 0, side),
          c.boltSize,
        ),
      );
    }
  }
  instanced('oil-tank-bolts', washerBoltGeometry(), materials.darkChrome, bolts, group);

  mesh(
    'oil-tank-bridge',
    sideSlab(roundedPolygon(d.bridge.outline, d.bridge.corner), d.bridge.halfDepth, d.bridge.bevel),
    materials.gloss,
    group,
  );

  const neck = mesh('oil-tank-filler', revolve(d.filler.profile, 'y'), materials.darkChrome, group);
  neck.position.copy(vec(d.filler.at));
  alignY(neck, vec(d.filler.axis));

  /* Feed and return hoses with fittings at both ends and a clamp near each end. */
  const h = d.hoses;
  const parts: HoseParts = { fittings: [], clamps: [] };
  for (const path of [h.feed, h.return]) {
    mesh('oil-tank-hose', hose(path.map(vec), h.radius, h.clampAt, parts), materials.grip, group);
  }
  instanced(
    'oil-tank-fittings',
    fittingGeometry(h.radius),
    materials.darkChrome,
    parts.fittings,
    group,
  );
  instanced(
    'oil-tank-hose-clamps',
    bandClampGeometry(h.radius, h.clamp.width, h.clamp.band, h.clamp.housing),
    materials.steel,
    parts.clamps,
    group,
  );
  return group;
}
