import { BufferGeometry, Group, Shape, Vector2, Vector3 } from 'three';
import { LOWER_FAIRING_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  at,
  barProfile,
  buttonBoltGeometry,
  denseSlab,
  densify,
  instanced,
  merge,
  mesh,
  placement,
  revolve,
  roundedOutline,
  roundedRect,
  sideSlab,
  skin,
  surfaceFrame,
  wrap,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import {
  fairingAlong,
  fairingBottom,
  fairingFace,
  fairingReach,
  fairingThickness,
  ROLL,
} from '../shared/lower-fairing.ts';

const d = LOWER_FAIRING_DIMENSIONS;

type OpeningId = keyof typeof d.openings;
const OPENING_IDS = Object.keys(d.openings) as OpeningId[];
const SIDES = [1, -1] as const;

/** Outline of the whole shell on the sheet, counter-clockwise from the bottom of the keel. */
function sheetOutline(): Vector2[] {
  const rear = (y: number): number => fairingReach(y).rear;
  /* The rolled edges reach past the bottom and the top of the body. */
  const over = ROLL - d.roll;
  const { corner } = fairingReach(d.bottom);
  const cut = d.pegCutout;
  const low = fairingBottom(rear(d.bottom));
  const half: { point: Pair; radius: number }[] = [
    { point: [corner, fairingBottom(corner) - over], radius: 0.05 },
    { point: [rear(low), low - over], radius: d.rearCorners[0] },
    { point: [rear(0.18), 0.18], radius: 0.05 },
    { point: [rear(cut.bottom), cut.bottom], radius: cut.mouth },
    { point: [fairingAlong(cut.x, cut.bottom), cut.bottom], radius: cut.corner },
    { point: [fairingAlong(cut.x, cut.top), cut.top], radius: cut.corner },
    { point: [rear(cut.top), cut.top], radius: cut.mouth },
    { point: [rear(0.38), 0.38], radius: 0.05 },
    { point: [rear(0.5), 0.5], radius: 0.05 },
    { point: [rear(d.top), d.top + over], radius: d.rearCorners[1] },
  ];
  const mirrored = half
    .map(({ point: [u, v], radius }) => ({ point: [-u, v] satisfies Pair, radius }))
    .reverse();
  const all = [{ point: [0, d.bottom - over] satisfies Pair, radius: 0.01 }, ...half, ...mirrored];
  return roundedOutline(
    all.map(({ point }) => point),
    all.map(({ radius }) => radius),
  );
}

/** Outline of an opening on the sheet, counter-clockwise. */
function openingOutline(id: OpeningId, side: 1 | -1): Vector2[] {
  const { keel, corner, radii } = d.openings[id];
  const outer = (y: number): number => fairingReach(y).corner - corner[0];
  const points: Pair[] = [
    [keel[0], keel[1]],
    [outer(corner[1]), corner[1]],
    [outer(corner[2]), corner[2]],
    [keel[0], keel[2]],
  ];
  return side > 0
    ? roundedOutline(points, radii)
    : roundedOutline(points.map(([u, v]): Pair => [-u, v]).reverse(), [...radii].reverse());
}

/**
 * Points of the faces on the sheet: rows up the body, closer round the rolled edges, crossed by
 * columns that follow the keel and the corners.
 */
function sheetLattice(): Vector2[] {
  const { front, corner: turn, side, rows, roll } = d.grid;
  const steps = (from: number, to: number, count: number): number[] =>
    Array.from({ length: count }, (_, k) => from + ((to - from) * (k + 1)) / count);
  const top = d.top - d.roll;
  const points: Vector2[] = [];
  const row = (height: (u: number) => number, reachAt: number): void => {
    const { corner, rear } = fairingReach(reachAt);
    const columns = [
      ...steps(0, corner - d.cornerRound, front),
      ...steps(corner - d.cornerRound, corner + d.cornerRound, turn),
      ...steps(corner + d.cornerRound, rear, side),
    ].filter((u, i, list) => i === 0 || u - at(list, i - 1) > d.step / 4);
    for (const u of [0, ...columns, ...columns.map((each) => -each)]) {
      points.push(new Vector2(u, height(u)));
    }
  };
  /* The bottom edge and its rows rise to the rear; they level out on the way up. */
  for (const past of steps(ROLL, 0, roll)) {
    row((u) => fairingBottom(Math.abs(u)) + d.roll - past, d.bottom);
  }
  for (const share of steps(0, 1, rows)) {
    row(
      (u) => {
        const low = fairingBottom(Math.abs(u)) + d.roll;
        return low + (top - low) * share;
      },
      d.bottom + (d.top - d.bottom) * share,
    );
  }
  for (const past of steps(0, ROLL, roll)) {
    row(() => top + past, d.top);
  }
  return points;
}

/** The glossy body: one closed shell with the openings cut through it. */
function shellGeometry(): BufferGeometry {
  const sheet = new Shape(sheetOutline());
  sheet.holes = OPENING_IDS.flatMap((id) =>
    SIDES.map((side) => new Shape(openingOutline(id, side))),
  );
  const half = d.thickness / 2;
  return wrap(
    denseSlab(sheet, half, half, d.step, -half, d.edgeSegments, sheetLattice()),
    fairingFace,
    fairingThickness,
  );
}

/** Flat face over a ring of points round its middle; it faces the way the ring runs clockwise. */
function fan(ring: readonly Vector3[]): BufferGeometry {
  const middle = ring
    .reduce((sum, point) => sum.add(point), new Vector3())
    .divideScalar(ring.length);
  const geometry = new BufferGeometry().setFromPoints([middle, ...ring]);
  geometry.setIndex(ring.flatMap((_, i) => [0, ((i + 1) % ring.length) + 1, i + 1]));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A closed cup behind an opening: its walls start under the rounded edge, in the middle of the
 * shell, and run back to a flat back. Bike space.
 */
function pocketGeometry(id: OpeningId, side: 1 | -1): BufferGeometry {
  const { thickness, taper } = d.pockets;
  const [low, high] = d.pockets[id];
  const backX = (y: number): number =>
    low[0] + ((high[0] - low[0]) * (y - low[1])) / (high[1] - low[1]);
  const corners = openingOutline(id, side).map(({ x, y }) => new Vector3(x, y, 0));
  const loop = densify([...corners, at(corners, 0)], d.step).slice(0, -1);
  /* The opening's outline moved out by `offset`, half-way through the shell. */
  const ring = (offset: number): Vector3[] =>
    loop.map((point, i) => {
      const along = at(loop, (i + 1) % loop.length)
        .clone()
        .sub(at(loop, i - 1))
        .normalize();
      const u = point.x + along.y * offset;
      const v = point.y - along.x * offset;
      const { point: face, normal } = surfaceFrame(fairingFace, u, v);
      return face.addScaledVector(normal, (-d.thickness / 2) * fairingThickness(u, v));
    });
  const back = (points: readonly Vector3[], behind: number): Vector3[] =>
    points.map((point) => new Vector3(backX(point.y) - behind, point.y, point.z));
  /* The inside meets the opening's own edge; the outside starts within the shell. */
  const inside = ring(0.0002);
  const outside = ring(thickness);
  const insideBack = back(ring(-taper), 0);
  const outsideBack = back(ring(thickness - taper), thickness);
  return merge([
    skin([insideBack, inside]),
    skin([inside, outside]),
    skin([outside, outsideBack]),
    fan([...insideBack].reverse()),
    fan(outsideBack),
  ]);
}

/**
 * Lower fairing in front of the engine, as in the photo: a glossy hollow body with four large
 * openings round a keel and a cross bar, dark pockets behind them, sides that widen downwards
 * to the down tubes with a cut-out round the footpeg arms, and its mounts on the down tubes.
 * Both sides of the bike share the meshes. Modelled in bike space.
 */
export function createLowerFairing(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'lower-fairing';
  mesh('lower-fairing-shell', shellGeometry(), materials.fairingShell, group);
  mesh(
    'lower-fairing-pockets',
    merge(OPENING_IDS.flatMap((id) => SIDES.map((side) => pocketGeometry(id, side)))),
    materials.matte,
    group,
  );

  /* Mounts: screw, spacer and plate, square to the bike's centre plane. */
  const { screws, screwSize, spacerRadius, plate } = d.mounts;
  const parts: BufferGeometry[] = [];
  const heads = screws.flatMap(([x, y]) => {
    const u = fairingAlong(x, y);
    return SIDES.map((side) => {
      const face = surfaceFrame(fairingFace, -side * u, y);
      const inner = Math.abs(face.point.z) - d.thickness * fairingThickness(u, y);
      const outer = plate.z + plate.thickness / 2;
      const half = (inner + 0.0015 - outer) / 2;
      parts.push(
        sideSlab(
          roundedRect(plate.length, plate.height, plate.height / 3, x - plate.length / 3, y),
          plate.thickness / 2,
          0.001,
          side * plate.z,
        ),
        revolve(barProfile(spacerRadius, half), 'z', { segments: 20 }).translate(
          x,
          y,
          side * (outer + half),
        ),
      );
      return placement(face.point, face.normal, screwSize);
    });
  });
  mesh('lower-fairing-mounts', merge(parts), materials.gloss, group);
  instanced('lower-fairing-screws', buttonBoltGeometry(), materials.darkChrome, heads, group);
  return group;
}
