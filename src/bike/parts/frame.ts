import {
  BoxGeometry,
  ExtrudeGeometry,
  Group,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Matrix4,
} from 'three';
import {
  FORK_DIMENSIONS,
  FRAME_DIMENSIONS,
  TYRES,
  type Pair,
  type TyreSpec,
} from '../../config/bike.ts';
import {
  alignY,
  at,
  barProfile,
  buttonBoltGeometry,
  degToRad,
  densify,
  hexBoltGeometry,
  hullOfCircles,
  instanced,
  merge,
  mesh,
  mirrorZ,
  placement,
  revolve,
  roundedPolygon,
  roundedRect,
  sideSlab,
  skin,
  smoothPath,
  sweep,
  tube,
  vec,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { tyreSection } from '../tyre.ts';

type FenderSpec = typeof FRAME_DIMENSIONS.rearFender | typeof FRAME_DIMENSIONS.frontFender;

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
function fenderGeometry(spec: FenderSpec, tyre: TyreSpec): BufferGeometry {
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

/** Chin spoiler with three vent slots per flank: dark recess, gloss frame, slats. */
function addChinSpoiler(group: Group, materials: BikeMaterials): void {
  const spoiler = FRAME_DIMENSIONS.chinSpoiler;
  mesh(
    'frame-chin-spoiler',
    sideSlab(hullOfCircles(spoiler.circles), spoiler.halfDepth, spoiler.bevel),
    materials.paint,
    group,
  );
  const v = spoiler.vents;
  const lean = degToRad(v.leanDeg);
  const recesses: BufferGeometry[] = [];
  const frames: BufferGeometry[] = [];
  const slats: Matrix4[] = [];
  for (const side of [1, -1]) {
    const face = side * (spoiler.halfDepth + 0.0004);
    for (const [cx, cy] of v.centers) {
      const recess = sideSlab(roundedRect(v.length, v.width, v.width / 2), 0.0008, 0, face);
      const frameShape = roundedRect(
        v.length + v.frame * 2,
        v.width + v.frame * 2,
        v.width / 2 + v.frame,
      );
      frameShape.holes.push(roundedRect(v.length, v.width, v.width / 2));
      const frame = new ExtrudeGeometry(frameShape, {
        depth: 0.0036,
        bevelEnabled: false,
        curveSegments: 4,
      }).translate(0, 0, face + side * 0.0012 - 0.0018);
      for (const geometry of [recess, frame]) {
        geometry.rotateZ(lean);
        geometry.translate(cx, cy, 0);
      }
      recesses.push(recess);
      frames.push(frame);
      const axis = new Vector3(Math.cos(lean), Math.sin(lean), 0);
      for (let k = 0; k < v.slats; k += 1) {
        const offset = ((k + 0.5) / v.slats - 0.5) * v.length;
        slats.push(
          placement(
            new Vector3(cx, cy, face + side * 0.0006).addScaledVector(axis, offset),
            new Vector3(0, 0, side),
            new Vector3(v.width, 0.0016, 0.0035),
            lean,
          ),
        );
      }
    }
  }
  mesh('frame-chin-vents', merge(recesses), materials.matte, group);
  mesh('frame-chin-vent-frames', merge(frames), materials.gloss, group);
  instanced('frame-chin-slats', new BoxGeometry(1, 1, 1), materials.gloss, slats, group);
}

/** Side covers under the seat, copper stripe along the lower edge, two bolts each. */
function addSideCovers(group: Group, materials: BikeMaterials): void {
  const c = FRAME_DIMENSIONS.sideCover;
  const cover = sideSlab(roundedPolygon(c.outline, c.corner), c.thickness / 2, c.bevel);
  const bolts: Matrix4[] = [];
  for (const side of [1, -1]) {
    const center = side * (c.z + c.thickness / 2);
    const panel = mesh('frame-side-cover', cover, materials.paint, group);
    panel.position.z = center;
    const face = center + side * (c.thickness / 2);
    mesh(
      'frame-side-cover-stripe',
      sweep(
        densify(
          [
            new Vector3(c.stripe.from[0], c.stripe.from[1], face),
            new Vector3(c.stripe.to[0], c.stripe.to[1], face),
          ],
          0.02,
        ),
        {
          radius: c.stripe.radius,
          radiusB: c.stripe.radius * 0.45,
          normalHint: new Vector3(0, 1, 0),
          radial: 10,
          caps: true,
        },
      ),
      materials.copper,
      group,
    );
    for (const [x, y] of c.bolts) {
      bolts.push(placement(new Vector3(x, y, face), new Vector3(0, 0, side), 0.014));
    }
  }
  instanced('frame-side-cover-bolts', buttonBoltGeometry(), materials.darkChrome, bolts, group);
}

/** Rear fender struts: gloss plates beside the fender with three bolts each. */
function addFenderStruts(group: Group, materials: BikeMaterials): void {
  const s = FRAME_DIMENSIONS.fenderStrut;
  const plate = sideSlab(hullOfCircles(s.circles), s.thickness / 2, s.thickness * 0.4);
  const bolts: Matrix4[] = [];
  for (const side of [1, -1]) {
    const strut = mesh('frame-fender-strut', plate, materials.gloss, group);
    strut.position.z = side * (s.z + s.thickness / 2);
    for (const [x, y] of s.bolts) {
      bolts.push(
        placement(new Vector3(x, y, side * (s.z + s.thickness)), new Vector3(0, 0, side), 0.016),
      );
    }
  }
  instanced('frame-fender-strut-bolts', hexBoltGeometry(), materials.darkChrome, bolts, group);
}

/** Forward controls: pegs with rubber rings, mounts, brake pedal (right) and shifter (left). */
function addForwardControls(group: Group, materials: BikeMaterials): void {
  const f = FRAME_DIMENSIONS.footpeg;
  const peg = revolve(f.profile, 'z', { segments: 24 });
  const pad = revolve(
    [
      [0, -f.pads.width / 2],
      [f.pads.radius - 0.002, -f.pads.width / 2],
      [f.pads.radius, -f.pads.width / 2 + 0.002],
      [f.pads.radius, f.pads.width / 2 - 0.002],
      [f.pads.radius - 0.002, f.pads.width / 2],
      [0, f.pads.width / 2],
    ],
    'y',
    { segments: 20 },
  );
  const pads: Matrix4[] = [];
  for (const side of [1, -1]) {
    const flip = (point: Vector3): Vector3 => (side > 0 ? point : mirrorZ(point));
    const center = flip(vec(f.center));
    const pegMesh = mesh('frame-footpeg', peg, materials.gloss, group);
    pegMesh.position.copy(center);
    for (let k = 0; k < f.pads.count; k += 1) {
      const z = ((k + 0.5) / f.pads.count - 0.5) * f.pads.span;
      pads.push(placement(center.clone().add(new Vector3(0, 0, z)), new Vector3(0, 0, 1)));
    }
    const pegInnerEnd = f.profile[0]?.[1] ?? 0;
    const inner = flip(vec(f.center).setZ(f.center[2] + pegInnerEnd));
    mesh(
      'frame-footpeg-mount',
      tube([flip(vec(f.mount)), inner], f.mountRadius),
      materials.gloss,
      group,
    );
  }
  instanced('frame-footpeg-pads', pad, materials.grip, pads, group);

  for (const [name, path] of [
    ['frame-brake-pedal', f.pedal],
    ['frame-shifter', f.shifter],
  ] as const) {
    const points = smoothPath(path.map(vec), 200);
    mesh(
      name,
      sweep(points, { radius: f.leverRadius, radial: 12, caps: true }),
      materials.darkChrome,
      group,
    );
    const end = at(points, -1);
    const tip = mesh(
      `${name}-pad`,
      revolve(
        [
          [0, -f.padLength / 2],
          [f.padRadius, -f.padLength / 2],
          [f.padRadius, f.padLength / 2],
          [0, f.padLength / 2],
        ],
        'z',
        { segments: 18 },
      ),
      materials.grip,
      group,
    );
    tip.position.copy(end);
  }
}

/**
 * Softail-style frame: steering head, backbone under the tank, seat rails, down tubes
 * wrapping under the engine to the swingarm pivot, hidden mono shock, swingarm,
 * both fenders, chin fairing and forward-control foot pegs. Modelled in bike space.
 */
export function createFrame(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'frame';
  const dims = FRAME_DIMENSIONS;
  const black = materials.gloss;

  const headBottom = LAYOUT.lowerClamp
    .clone()
    .addScaledVector(LAYOUT.steeringUp, dims.headTube.inset);
  const headTop = LAYOUT.upperClamp
    .clone()
    .addScaledVector(
      LAYOUT.steeringUp,
      -(FORK_DIMENSIONS.clamp.upperThickness + dims.headTube.inset),
    );
  mesh('frame-head-tube', tube([headBottom, headTop], dims.headTube.radius), black, group);
  mesh('frame-backbone', tube(dims.backbone.map(vec), dims.tubeRadius), black, group);

  for (const [name, path] of [
    ['seat-rail', dims.seatRail],
    ['seat-post', dims.seatPost],
    ['down-tube', dims.downTube],
  ] as const) {
    const right = path.map(vec);
    mesh(`frame-${name}-right`, tube(right, dims.tubeRadius), black, group);
    mesh(`frame-${name}-left`, tube(right.map(mirrorZ), dims.tubeRadius), black, group);
  }

  const pivot = LAYOUT.swingarmPivot;
  const pivotTube = mesh(
    'frame-pivot',
    revolve(barProfile(dims.pivotRadius, dims.pivotHalfLength), 'z'),
    black,
    group,
  );
  pivotTube.position.copy(pivot);

  const arm = dims.swingarm;
  const rearAxle = LAYOUT.rearAxle;
  const armGeometry = sideSlab(
    hullOfCircles([
      [pivot.x, pivot.y, arm.pivotRadius],
      [rearAxle.x, rearAxle.y, arm.axleRadius],
    ]),
    arm.halfDepth,
    arm.halfDepth / 2,
  );
  for (const side of [1, -1]) {
    const armMesh = mesh('frame-swingarm', armGeometry, black, group);
    armMesh.position.z = side * arm.halfSpacing;
  }
  const braceAlong = (arm.braceX - pivot.x) / (rearAxle.x - pivot.x);
  const braceY = pivot.y + braceAlong * (rearAxle.y - pivot.y);
  const brace = mesh(
    'frame-swingarm-brace',
    revolve(barProfile(arm.braceRadius, arm.halfSpacing), 'z'),
    black,
    group,
  );
  brace.position.set(arm.braceX, braceY, 0);

  const shockFrom = vec(dims.shock.from);
  const shockAxis = vec(dims.shock.to).sub(shockFrom);
  const shockLength = shockAxis.length();
  const shock = mesh(
    'frame-shock',
    revolve(
      dims.shock.profile.map(([radius, along]): Pair => [radius, along * shockLength]),
      'y',
    ),
    black,
    group,
  );
  shock.position.copy(shockFrom);
  alignY(shock, shockAxis);

  const rearFender = mesh(
    'frame-fender-rear',
    fenderGeometry(dims.rearFender, TYRES.rear),
    materials.paint,
    group,
  );
  rearFender.position.copy(rearAxle);
  const frontFender = mesh(
    'frame-fender-front',
    fenderGeometry(dims.frontFender, TYRES.front),
    materials.paint,
    group,
  );
  frontFender.position.copy(LAYOUT.frontAxle);

  addChinSpoiler(group, materials);
  addSideCovers(group, materials);
  addFenderStruts(group, materials);
  addForwardControls(group, materials);
  return group;
}
