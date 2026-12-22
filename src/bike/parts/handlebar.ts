import { Group, Quaternion, Shape, Vector2, Vector3, type BufferGeometry } from 'three';
import { HANDLEBAR_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  alignY,
  at,
  hexBoltGeometry,
  instanced,
  merge,
  mesh,
  mitreEnd,
  placement,
  revolve,
  sideSlab,
  sweep,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import {
  baseTube,
  gripSectionRadius,
  gripTube,
  handlebarSide,
  perchDistance,
  uprightTube,
  type BarTube,
  type HandlebarSide,
} from '../shared/handlebar.ts';

const d = HANDLEBAR_DIMENSIONS;

/** Direction of a tube's axis at one of its ends, along the run of the path. */
function endDirection({ path }: BarTube, end: 'start' | 'end'): Vector3 {
  const [from, to] = end === 'start' ? [at(path, 0), at(path, 1)] : [at(path, -2), at(path, -1)];
  return to.clone().sub(from).normalize();
}

/**
 * Section axis of a tube that starts on a mitre plane where another tube ends: the other's
 * axis mirrored in the plane, so the two rings share their points and the weld has no cracks.
 */
function acrossMitre(axis: Vector3, plane: Vector3): Vector3 {
  return axis.clone().addScaledVector(plane, -2 * axis.dot(plane));
}

/** Drops the samples within reach of the mitre at the start of a path, so the cut has room. */
function clearStart(tube: BarTube, reach: number): BarTube {
  const start = at(tube.path, 0);
  return {
    ...tube,
    path: tube.path.filter((point, i) => i === 0 || point.distanceTo(start) > reach),
  };
}

/** The open end of the tube inside the grip: the cut face, the wall and the bore. */
function tubeEndGeometry(s: HandlebarSide): BufferGeometry {
  const { thinRadius, tubeEnd } = d.bar;
  const bore = thinRadius - tubeEnd.wall;
  const geometry = revolve(
    [
      [thinRadius, 0],
      [bore, 0],
      [bore, -tubeEnd.depth],
      [0, -tubeEnd.depth],
    ],
    'y',
    { segments: d.bar.radial, crease: 30 },
  );
  const holder = new Group();
  alignY(holder, s.along);
  holder.position.copy(s.barEnd).addScaledVector(s.along, -tubeEnd.inset);
  holder.updateMatrix();
  return geometry.applyMatrix4(holder.matrix);
}

/**
 * The bar from the photo in gloss black lacquer: five swept tubes that meet on mitre planes in
 * sharp welded points, two at the bottom and two at the top. The 2 in tube tapers to 1 in under
 * the riser clamps and under the controls.
 */
function barGeometry(): BufferGeometry {
  const { radial, radius } = d.bar;
  const outward = new Vector3(0, 0, 1);
  const up = new Vector3(0, 1, 0);
  const base = baseTube();
  const baseGeometry = sweep(base.path, {
    radius: base.radius,
    radial,
    normalHint: up,
  });

  const build = (side: 1 | -1): BufferGeometry => {
    const s = handlebarSide(side);
    const out = outward.clone().multiplyScalar(side);
    const upright = uprightTube(s);
    const rise = endDirection(upright, 'start');
    const crest = endDirection(upright, 'end');
    const grip = gripTube(s);
    const reach = endDirection(grip, 'start');
    const foot = out.clone().add(rise).normalize();
    const point = crest.clone().add(reach).normalize();
    /* The ring on the inside of the corner slides this far along the tube. */
    const slide = radius * Math.tan(crest.angleTo(reach) / 2) + 0.003;

    mitreEnd(baseGeometry, side > 0 ? 'start' : 'end', radial, s.bottom, out, foot);
    const uprightAxis = acrossMitre(up, foot);
    const uprightGeometry = sweep(upright.path, {
      radius: upright.radius,
      radial,
      normalHint: uprightAxis,
    });
    mitreEnd(uprightGeometry, 'start', radial, s.bottom, rise, foot);
    mitreEnd(uprightGeometry, 'end', radial, s.top, crest, point);
    const cut = clearStart(grip, slide);
    /* The bow is flat, so the section axis turns with the tube from end to end. */
    const bow = new Quaternion().setFromUnitVectors(rise, crest);
    const gripGeometry = sweep(cut.path, {
      radius: cut.radius,
      radial,
      normalHint: acrossMitre(uprightAxis.clone().applyQuaternion(bow), point),
    });
    mitreEnd(gripGeometry, 'start', radial, s.top, reach, point);
    return merge([uprightGeometry, gripGeometry, tubeEndGeometry(s)]);
  };
  const sides = [build(1), build(-1)];
  return merge([baseGeometry, ...sides]);
}

/** Split round clamp of one riser, centred on the bar's axis (z): two halves and their ears. */
function clampGeometry(): BufferGeometry {
  const { clamp, ear } = d.riser;
  const half = clamp.width / 2;
  const { chamfer, radius } = clamp;
  const bore = d.bar.thinRadius;
  const ring: Pair[] = [
    [bore, -half],
    [radius - chamfer, -half],
    [radius, -half + chamfer],
    [radius, half - chamfer],
    [radius - chamfer, half],
    [bore, half],
  ];
  const gap = clamp.split / 2;
  const cut = (Math.asin(gap / radius) * 180) / Math.PI;
  const parts: BufferGeometry[] = [];
  for (const up of [1, -1]) {
    const from = up > 0 ? cut : 180 + cut;
    parts.push(
      revolve(ring, 'z', { segments: 24, fromDeg: from, toDeg: from + 180 - cut * 2, crease: 30 }),
    );
    for (const end of [1, -1]) {
      const x = (reach: number): number => end * reach;
      const y = (height: number): number => up * height;
      const lug = new Shape([
        new Vector2(x(ear.from), y(gap)),
        new Vector2(x(ear.to), y(gap)),
        new Vector2(x(ear.to), y(ear.half - ear.corner)),
        new Vector2(x(ear.to - ear.corner), y(ear.half)),
        new Vector2(x(ear.from), y(ear.half)),
      ]);
      parts.push(sideSlab(lug, ear.width / 2, ear.bevel));
    }
  }
  return merge(parts);
}

/**
 * Pointed 2 in ape-hanger on two risers with split clamps (gloss black, two bolts each), with
 * rubber grommets where the lines of the controls enter it. The controls, mirrors and cables
 * are objects of their own.
 * Origin: top of the upper fork clamp on the steering axis; axes are bike axes.
 */
export function createHandlebar(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'handlebar';

  /* The risers stand square on the upper clamp, which leans back with the fork. */
  const risers = new Group();
  risers.name = 'handlebar-risers';
  risers.rotation.z = LAYOUT.rake;
  group.add(risers);
  const { halfSpacing, forward, height, post, ear, bolt } = d.riser;
  const pair = (geometry: () => BufferGeometry, y: number): BufferGeometry =>
    merge([1, -1].map((side) => geometry().translate(forward, y, side * halfSpacing)));
  mesh(
    'handlebar-riser',
    pair(() => revolve(post, 'y', { segments: 32 }), 0),
    materials.gloss,
    risers,
  );
  mesh('handlebar-clamp', pair(clampGeometry, height), materials.gloss, risers);
  instanced(
    'handlebar-clamp-bolts',
    hexBoltGeometry(),
    materials.darkChrome,
    [1, -1].flatMap((side) =>
      [1, -1].map((end) =>
        placement(
          new Vector3(forward + end * bolt.at, height + ear.half, side * halfSpacing),
          undefined,
          bolt.size,
        ),
      ),
    ),
    risers,
  );

  mesh('handlebar-bar', barGeometry(), materials.lacquer, group);

  const { grommet, runs } = d.lines;
  instanced(
    'handlebar-grommets',
    revolve(
      [
        [0, -grommet.height],
        [grommet.radius, -grommet.height],
        [grommet.radius, grommet.height * 0.5],
        [grommet.radius * 0.8, grommet.height],
        [0, grommet.height],
      ],
      'y',
      { segments: 16 },
    ),
    materials.grip,
    ([1, -1] as const).flatMap((side) => {
      const s = handlebarSide(side);
      return runs.map(({ x, entry }) => {
        const radius = gripSectionRadius(perchDistance(s) + entry);
        const out = new Vector3(x, -Math.sqrt(radius ** 2 - x ** 2), 0);
        return placement(
          s.toFrame([out.x, out.y, entry]),
          out.clone().applyQuaternion(s.quaternion),
        );
      });
    }),
    group,
  );
  return group;
}
