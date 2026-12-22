import {
  Group,
  Matrix4,
  Path,
  Shape,
  ShapeGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { HANDLEBAR_DIMENSIONS, type Circle, type Pair } from '../../config/bike.ts';
import {
  at,
  densify,
  hullOfCircles,
  merge,
  mesh,
  placement,
  plate,
  revolve,
  roundedRect,
  smoothPath,
  sweep,
  vec,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import {
  gripSectionRadius,
  handlebarSide,
  perchDistance,
  type HandlebarSide,
} from '../shared/handlebar.ts';

const d = HANDLEBAR_DIMENSIONS;

/** Ribbed grip sleeve with an inner flange and a bar-end cap, bored for the tube, along +y. */
function gripProfile(): Pair[] {
  const g = d.grip;
  const profile: Pair[] = [
    [0, g.length - d.bar.tubeEnd.inset + 0.001],
    [d.controlBore, g.length - d.bar.tubeEnd.inset + 0.001],
    [d.controlBore, 0],
    [g.flangeRadius, 0],
    [g.flangeRadius, 0.005],
    [g.radius, 0.011],
  ];
  const ribStart = 0.018;
  const ribEnd = g.length - 0.02;
  const pitch = (ribEnd - ribStart) / g.ribs;
  for (let k = 0; k < g.ribs; k += 1) {
    const y = ribStart + k * pitch;
    profile.push([g.radius, y], [g.radius - g.ribDepth, y + pitch * 0.35]);
    profile.push([g.radius - g.ribDepth, y + pitch * 0.65], [g.radius, y + pitch]);
  }
  profile.push(
    [g.radius, g.length - 0.012],
    [g.endRadius, g.length - 0.009],
    [g.endRadius, g.length - 0.002],
    [g.endRadius - 0.003, g.length],
    [0, g.length],
  );
  return profile;
}

/** Perch clamp along +y, centred on the origin: a band round the bar, open for the tube. */
function perchProfile(): Pair[] {
  const { length, radius } = d.perch;
  const bore = d.controlBore;
  const half = length / 2;
  return [
    [bore, -half],
    [radius - 0.002, -half],
    [radius, -half + 0.002],
    [radius, half - 0.002],
    [radius - 0.002, half],
    [bore, half],
    [bore, -half],
  ];
}

/** Oval switch housing outboard of the perch in the controls frame, bored for the tube. */
function housingGeometry(side: 1 | -1): BufferGeometry {
  const { length, radius, radiusB } = d.switchHousing;
  const swell = (t: number): number => 0.82 + 0.18 * Math.sin(Math.PI * t);
  const from = d.perch.length / 2;
  const ends = [from, from + length].map((z) => new Vector3(0, 0, z * side));
  const shell = sweep(densify(ends, 0.006), {
    radius: (t) => radius * swell(t),
    radiusB: (t) => radiusB * swell(t),
    normalHint: new Vector3(0, 1, 0),
    radial: 24,
  });
  const faces = ends.map((end, i) => {
    const outline = new Shape().absellipse(
      0,
      0,
      radiusB * swell(0),
      radius * swell(0),
      0,
      Math.PI * 2,
    );
    outline.holes.push(new Path().absarc(0, 0, d.controlBore, 0, Math.PI * 2, true));
    const face = new ShapeGeometry(outline, 12);
    /* The inner face looks at the perch, the outer one at the grip. */
    return ((i === 0) === side > 0 ? face.rotateY(Math.PI) : face).translate(0, 0, end.z);
  });
  return merge([shell, ...faces]);
}

/** Two lugs round the lever and the web that joins them to the perch, in the controls frame. */
function bracketGeometry(side: 1 | -1, lugFrom: number, lugTo: number): BufferGeometry {
  const { bracket } = d.lever;
  const { x, y, z } = vec(at(d.lever.path, 0));
  const root: Circle = [bracket.root, 0, bracket.rootRadius];
  const lug = hullOfCircles([root, [x, -z * side, bracket.lugRadius]]);
  const web = hullOfCircles([[bracket.root, 0, bracket.webRadius]]);
  return merge([
    plate(lug, bracket.lug, 0.0012).translate(0, y + lugFrom, 0),
    plate(lug, bracket.lug, 0.0012).translate(0, y - lugTo, 0),
    plate(web, lugTo * 2).translate(0, y - lugTo, 0),
  ]);
}

/** Lines from under the perch and the housing into the bar's grommets, in the controls frame. */
function linesGeometry(s: HandlebarSide): BufferGeometry {
  return merge(
    d.lines.runs.map(({ radius, x, path, entry }) => {
      const bar = gripSectionRadius(perchDistance(s) + entry);
      const wall = -Math.sqrt(bar ** 2 - x ** 2);
      const end = s.local([x, wall - d.lines.gap, entry]);
      const before = s.local([x, wall - d.lines.grommet.height * 2, entry]);
      const points = path.map(([y, z]) => s.local([x, y, z]));
      return sweep(smoothPath([...points, before, end], 130), { radius, radial: 8, caps: true });
    }),
  );
}

/**
 * Levers and grips on both bar ends: ribbed rubber grips with bar-end caps, oval switch
 * housings, lever perch clamps, the front brake master cylinder with its reservoir (right)
 * and the clutch perch (left), black-chrome blade levers on pivots in a bracket on the perch,
 * and the lines that dip under the bar and enter it. A part of both sides is one mesh, a
 * single draw.
 * Handlebar frame (see handlebar.ts).
 */
export function createControls(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'controls';
  const { bracket, flat } = d.lever;
  const pivot = at(d.lever.path, 0);
  const lugFrom = flat + bracket.gap;
  const lugTo = lugFrom + bracket.lug;
  const pair = (
    name: string,
    material: Material,
    build: (s: HandlebarSide) => BufferGeometry,
    frame: (s: HandlebarSide) => Matrix4,
    sides: readonly (1 | -1)[] = [1, -1],
  ): void => {
    const built = sides.map((side) => {
      const s = handlebarSide(side);
      return build(s).applyMatrix4(frame(s));
    });
    mesh(name, merge(built), material, group);
  };
  /* Local frame of the controls: x forward, y up, z outwards along the bar. */
  const controls = ({ perchCenter, quaternion }: HandlebarSide): Matrix4 =>
    new Matrix4().compose(perchCenter, quaternion, new Vector3(1, 1, 1));

  pair(
    'handlebar-grip',
    materials.grip,
    () => revolve(gripProfile(), 'y', { segments: 18 }),
    (s) => placement(s.gripStart, s.along),
  );
  pair(
    'handlebar-perch',
    materials.gloss,
    () => revolve(perchProfile(), 'y', { segments: 24, crease: 30 }),
    (s) => placement(s.perchCenter, s.along),
  );
  pair('handlebar-switch', materials.gloss, ({ side }) => housingGeometry(side), controls);

  /* The front brake: on the right only. */
  const { depth, width, corner, height, lift, inboard } = d.reservoir;
  pair(
    'handlebar-reservoir',
    materials.gloss,
    () =>
      plate(roundedRect(depth, width, corner), height, 0.004).translate(
        0.006,
        lift - height / 2,
        -inboard,
      ),
    controls,
    [1],
  );
  pair(
    'handlebar-reservoir-lid',
    materials.darkChrome,
    () =>
      plate(roundedRect(depth * 0.86, width * 0.86, corner * 0.8), 0.004, 0.0015).translate(
        0.006,
        lift + height / 2,
        -inboard,
      ),
    controls,
    [1],
  );
  const { at: middle, radius, from, to } = d.masterCylinder;
  pair(
    'handlebar-master-cylinder',
    materials.lacquer,
    () =>
      revolve(
        [
          [0, from],
          [radius - 0.003, from],
          [radius, from + 0.003],
          [radius, to],
          [0, to],
        ],
        'z',
        { segments: 24, crease: 40 },
      ).translate(middle[0], middle[1], 0),
    controls,
    [1],
  );

  pair(
    'handlebar-lever-bracket',
    materials.gloss,
    ({ side }) => bracketGeometry(side, lugFrom, lugTo),
    controls,
  );
  pair(
    'handlebar-lever',
    materials.leverChrome,
    (s) =>
      sweep(smoothPath(d.lever.path.map(s.local), 200), {
        radius: (t) => flat * (1 - 0.35 * t),
        radiusB: d.lever.radius,
        normalHint: new Vector3(0, 1, 0),
        radial: 12,
        caps: true,
      }),
    controls,
  );
  pair(
    'handlebar-lever-pivot',
    materials.gloss,
    (s) => {
      const { x, y, z } = s.local(pivot);
      return revolve(
        [
          [0, -lugTo - 0.002],
          [d.lever.pivotRadius, -lugTo - 0.002],
          [d.lever.pivotRadius, lugTo + 0.002],
          [0, lugTo + 0.002],
        ],
        'y',
        { segments: 16 },
      ).translate(x, y, z);
    },
    controls,
  );
  pair('handlebar-lines', materials.grip, linesGeometry, controls);
  return group;
}
