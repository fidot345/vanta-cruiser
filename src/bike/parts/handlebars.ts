import { ExtrudeGeometry, Group, Quaternion, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import { BIKE_DETAIL, HANDLEBAR_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  alignY,
  at,
  degToRad,
  densify,
  filletPath,
  hexBoltGeometry,
  instanced,
  mesh,
  mirrorZ,
  placement,
  plate,
  revolve,
  roundedRect,
  smoothPath,
  sweep,
  vec,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Piecewise-linear bar radius by distance from the centre of the bar. */
function barRadius(distance: number, bottom: number, top: number): number {
  const r = HANDLEBAR_DIMENSIONS.radii;
  const keys: Pair[] = [
    [0, r.center],
    [bottom - 0.02, r.center],
    [bottom + 0.03, r.upright],
    [top - 0.04, r.belowTop],
    [top + 0.03, r.grip],
    [Number.POSITIVE_INFINITY, r.grip],
  ];
  for (let i = 1; i < keys.length; i += 1) {
    const [d0, r0] = at(keys, i - 1);
    const [d1, r1] = at(keys, i);
    if (distance <= d1) {
      return Number.isFinite(d1) ? lerp(r0, r1, (distance - d0) / (d1 - d0)) : r0;
    }
  }
  return r.grip;
}

/** Ribbed grip sleeve with an inner flange and a bar-end cap, along +y from 0. */
function gripProfile(): Pair[] {
  const g = HANDLEBAR_DIMENSIONS.grip;
  const profile: Pair[] = [
    [0, 0],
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

/** Teardrop oval mirror head: inner end at the origin, length along +x, height along y. */
function mirrorShape(scale = 1): Shape {
  const m = HANDLEBAR_DIMENSIONS.mirror;
  const points: Vector2[] = [];
  const samples = BIKE_DETAIL.circleSamples * 2;
  for (let i = 0; i < samples; i += 1) {
    const angle = (i / samples) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const taper = cos < 0 ? 1 - (1 - m.innerTaper) * Math.abs(cos) ** 1.4 : 1;
    const x = (m.length / 2) * Math.sign(cos) * Math.abs(cos) ** 0.8;
    points.push(new Vector2((m.length / 2 + x) * scale, (m.height / 2) * sin * taper * scale));
  }
  return new Shape(points);
}

/**
 * Pointed fat ape-hanger with sharp bends on two risers and a clamp block; ribbed grips,
 * switch housings, lever perches with a brake master cylinder (right) and clutch perch
 * (left), blade levers, teardrop mirrors on long drop stalks, and the brake line and
 * clutch cable running down to the steering head.
 * Origin: top of the upper fork clamp on the steering axis; axes are bike axes.
 */
export function createHandlebars(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'handlebars';
  const d = HANDLEBAR_DIMENSIONS;

  const riserGeometry = revolve(
    [
      [0, 0],
      [d.riser.radius, 0],
      [d.riser.radius, d.riser.height - 0.004],
      [d.riser.radius - 0.004, d.riser.height],
      [0, d.riser.height],
    ],
    'y',
  );
  for (const side of [1, -1]) {
    const riser = mesh('handlebar-riser', riserGeometry, materials.gloss, group);
    riser.position.z = side * d.riser.halfSpacing;
  }

  const clampCenter = new Vector3(0, d.riser.height + d.clamp.height / 2, 0);
  const clamp = mesh(
    'handlebar-clamp',
    plate(roundedRect(d.clamp.depth, d.clamp.width, d.clamp.corner), d.clamp.height, d.clamp.bevel),
    materials.gloss,
    group,
  );
  clamp.position.y = d.riser.height;
  const bolt = hexBoltGeometry();
  const boltTransforms = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      placement(
        new Vector3(sx * d.clamp.depth * 0.28, d.riser.height + d.clamp.height, sz * 0.045),
        undefined,
        0.012,
      ),
    ),
  );
  instanced('handlebar-clamp-bolts', bolt, materials.darkChrome, boltTransforms, group);

  /* Bar: corners mirrored to the left, filleted tight so the bends stay sharp. */
  const right = d.barCorners.map((point) => vec(point).add(clampCenter));
  const corners = [...right.slice(1).reverse().map(mirrorZ), ...right];
  const [bottomBend, topBend] = d.bendRadii;
  const path = densify(filletPath(corners, [topBend, bottomBend, 0, bottomBend, topBend]), 0.012);
  const bottomAt = at(right, 1).distanceTo(at(right, 0));
  const topAt = bottomAt + at(right, 2).distanceTo(at(right, 1));
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += at(path, i).distanceTo(at(path, i - 1));
  }
  mesh(
    'handlebar-bar',
    sweep(path, {
      radius: (t) => barRadius(Math.abs(t - 0.5) * total, bottomAt, topAt),
      radial: 20,
      caps: true,
    }),
    materials.gloss,
    group,
  );

  const grip = revolve(gripProfile(), 'y', { segments: 18 });
  const tip = at(right, 3);
  const direction = tip.clone().sub(at(right, 2)).normalize();

  for (const side of [1, -1] as const) {
    const flip = (point: Vector3): Vector3 => (side > 0 ? point.clone() : mirrorZ(point));
    const barEnd = flip(tip);
    const along = flip(direction).normalize();
    const gripStart = barEnd.clone().addScaledVector(along, -d.grip.length);
    const gripMesh = mesh('handlebar-grip', grip, materials.grip, group);
    gripMesh.position.copy(gripStart);
    alignY(gripMesh, along);

    const housingEnd = gripStart.clone().addScaledVector(along, -0.003);
    const housingStart = housingEnd.clone().addScaledVector(along, -d.switchHousing.length);
    mesh(
      'handlebar-switch',
      sweep(densify([housingStart, housingEnd], 0.006), {
        radius: (t) => d.switchHousing.radius * (0.82 + 0.18 * Math.sin(Math.PI * t)),
        radiusB: (t) => d.switchHousing.radiusB * (0.82 + 0.18 * Math.sin(Math.PI * t)),
        normalHint: new Vector3(0, 1, 0),
        radial: 20,
        caps: true,
      }),
      materials.gloss,
      group,
    );

    const perchCenter = housingStart.clone().addScaledVector(along, -d.perch.length / 2);
    mesh(
      'handlebar-perch',
      sweep(
        [
          perchCenter.clone().addScaledVector(along, -d.perch.length / 2),
          perchCenter.clone().addScaledVector(along, d.perch.length / 2),
        ],
        { radius: d.perch.radius, radial: 18, caps: true },
      ),
      materials.gloss,
      group,
    );

    /* Local frame of the controls: x forward, y up, z outwards along the bar. */
    const controls = new Group();
    controls.name = side > 0 ? 'handlebar-controls-right' : 'handlebar-controls-left';
    controls.position.copy(perchCenter);
    const outward = new Vector3(along.x, 0, along.z).normalize();
    controls.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, side), outward));
    group.add(controls);
    const local = (point: readonly [number, number, number]): Vector3 =>
      new Vector3(point[0], point[1], point[2] * side);

    if (side > 0) {
      const r = d.reservoir;
      const reservoir = mesh(
        'handlebar-reservoir',
        plate(roundedRect(r.depth, r.width, r.corner), r.height, 0.004),
        materials.gloss,
        controls,
      );
      reservoir.position.set(0.006, r.lift - r.height / 2, -r.width * 0.15);
      const lid = mesh(
        'handlebar-reservoir-lid',
        plate(roundedRect(r.depth * 0.86, r.width * 0.86, r.corner * 0.8), 0.004, 0.0015),
        materials.darkChrome,
        controls,
      );
      lid.position.set(0.006, r.lift + r.height / 2, -r.width * 0.15);
    }

    const leverPath = smoothPath(d.lever.path.map(local), 200);
    mesh(
      'handlebar-lever',
      sweep(leverPath, {
        radius: (t) => d.lever.flat * (1 - 0.35 * t),
        radiusB: d.lever.radius,
        normalHint: new Vector3(0, 1, 0),
        radial: 12,
        caps: true,
      }),
      materials.darkChrome,
      controls,
    );
    const pivot = mesh(
      'handlebar-lever-pivot',
      revolve(
        [
          [0, -0.014],
          [d.lever.pivotRadius, -0.014],
          [d.lever.pivotRadius, 0.014],
          [0, 0.014],
        ],
        'y',
        { segments: 16 },
      ),
      materials.gloss,
      controls,
    );
    pivot.position.copy(local(at(d.lever.path, 0)));

    const stalkPoints = smoothPath(d.mirror.stalk.map(local), 200);
    mesh(
      'handlebar-mirror-stalk',
      sweep(stalkPoints, { radius: d.mirror.stalkRadius, radial: 12, caps: true }),
      materials.darkChrome,
      controls,
    );
    const head = new Group();
    head.name = 'handlebar-mirror';
    head.position.copy(at(stalkPoints, -1));
    head.rotation.set(degToRad(d.mirror.tiltDeg) * side, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
    controls.add(head);
    const shell = new ExtrudeGeometry(mirrorShape(), {
      depth: d.mirror.thickness - 0.012,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelOffset: -0.006,
      bevelSegments: 4,
      curveSegments: 8,
    });
    shell.translate(0, 0, -(d.mirror.thickness - 0.012) / 2);
    mesh('handlebar-mirror-shell', shell, materials.gloss, head);
    const glass = new ShapeGeometry(mirrorShape(0.9));
    glass.translate(d.mirror.length * 0.05, 0, 0);
    const glassMesh = mesh('handlebar-mirror-glass', glass, materials.reflector, head);
    glassMesh.rotation.x = side > 0 ? 0 : Math.PI;
    glassMesh.position.z =
      side > 0 ? d.mirror.thickness / 2 + 0.0005 : -d.mirror.thickness / 2 - 0.0005;

    /* Brake line (right) and clutch cable (left) down to the steering head. */
    const upright = flip(at(right, 2));
    const bottom = flip(at(right, 1));
    const cablePath = smoothPath(
      [
        perchCenter.clone().add(new Vector3(0.02, -0.025, 0)),
        upright.clone().add(new Vector3(0.05, -0.05, -0.02 * side)),
        bottom.clone().add(new Vector3(0.05, 0.05, -0.02 * side)),
        new Vector3(0.09, 0.02, 0.04 * side),
        new Vector3(0.11, -0.12, 0.03 * side),
      ],
      120,
    );
    mesh(
      side > 0 ? 'handlebar-brake-line' : 'handlebar-clutch-cable',
      sweep(cablePath, { radius: d.cable.radius, radial: 10 }),
      materials.grip,
      group,
    );
  }
  return group;
}
