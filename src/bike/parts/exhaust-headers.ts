import {
  CylinderGeometry,
  Group,
  Path,
  Vector3,
  type Matrix4,
  type MeshPhysicalMaterial,
} from 'three';
import {
  ENGINE_DIMENSIONS,
  EXHAUST_DIMENSIONS,
  type Pair,
  type Triple,
} from '../../config/bike.ts';
import {
  at,
  buttonBoltGeometry,
  densify,
  filletPath,
  framePlacement,
  hexBoltGeometry,
  hullOfCircles,
  instanced,
  mesh,
  pathLength,
  placement,
  plate,
  revolve,
  roundedRect,
  sideSlab,
  sweep,
  vec,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';
import { bandClampGeometry } from '../shared/clamp.ts';

const d = EXHAUST_DIMENSIONS;
const UP = new Vector3(0, 1, 0);
const OUT = new Vector3(0, 0, 1);

interface HeaderSpec {
  stub: number;
  corners: readonly Triple[];
  bends: readonly number[];
}

/** Part of a polyline between two distances along it, cut exactly at both ends. */
function cutPath(points: readonly Vector3[], from: number, to: number): Vector3[] {
  const result: Vector3[] = [];
  let travelled = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = at(points, i - 1);
    const b = at(points, i);
    const step = a.distanceTo(b);
    const start = travelled;
    const end = travelled + step;
    if (end >= from && start <= to) {
      if (result.length === 0) {
        result.push(a.clone().lerp(b, Math.max(0, (from - start) / step)));
      }
      result.push(end <= to ? b.clone() : a.clone().lerp(b, (to - start) / step));
    }
    travelled = end;
  }
  return result;
}

/** Point and unit direction at a distance along a polyline. */
function frameAt(points: readonly Vector3[], distance: number): { point: Vector3; along: Vector3 } {
  let travelled = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = at(points, i - 1);
    const b = at(points, i);
    const step = a.distanceTo(b);
    if (travelled + step >= distance || i === points.length - 1) {
      const f = Math.min(Math.max((distance - travelled) / step, 0), 1);
      return { point: a.clone().lerp(b, f), along: b.clone().sub(a).normalize() };
    }
    travelled += step;
  }
  return { point: at(points, 0).clone(), along: UP.clone() };
}

/**
 * Centre line of a header: from inside the port boss, straight out along the port
 * direction past the flange, then through the corners with mandrel bends into the inlet.
 */
function headerPath(port: Vector3, direction: Vector3, spec: HeaderSpec, inlet: Vector3) {
  const flange = port.clone().addScaledVector(direction, ENGINE_DIMENSIONS.portBoss.length);
  const start = flange.clone().addScaledVector(direction, -d.flange.pipeInset);
  const stubEnd = flange.clone().addScaledVector(direction, spec.stub);
  const corners = [stubEnd, ...spec.corners.map(vec)];
  const bent = filletPath([start, ...corners, inlet], [...spec.bends], d.bendSegments);
  return { flange, points: densify(bent, d.ringStep) };
}

/**
 * Port flange in its own frame (+y along the pipe, ears along x): the oval plate with two
 * ears, holed for the pipe, chamfered.
 */
function flangeGeometry() {
  const f = d.flange;
  const shape = hullOfCircles([
    [0, 0, f.radius],
    [f.earSpan, 0, f.earRadius],
    [-f.earSpan, 0, f.earRadius],
  ]);
  const hole = hullOfCircles([[0, 0, d.headerRadius + 0.0004]]);
  shape.holes.push(hole);
  return plate(shape, f.thickness, 0.0015);
}

/**
 * Split retaining ring and heat rings round the pipe just outside the flange, one lathe
 * along +y from the flange face: it hugs the pipe between the rings.
 */
function collarGeometry() {
  const { retainer, heatRings } = d.flange;
  const skin = d.headerRadius + 0.0003;
  const profile: Pair[] = [
    [skin, 0],
    [retainer.radius - 0.0012, 0],
    [retainer.radius, 0.0012],
    [retainer.radius, retainer.length - 0.0015],
    [retainer.radius - 0.0015, retainer.length],
    [skin, retainer.length],
  ];
  for (let k = 0; k < heatRings.count; k += 1) {
    const from = heatRings.from + k * heatRings.pitch;
    const to = from + heatRings.length;
    profile.push(
      [skin, from],
      [heatRings.radius - 0.0006, from],
      [heatRings.radius, from + 0.0008],
      [heatRings.radius, to - 0.0008],
      [heatRings.radius - 0.0006, to],
      [skin, to],
    );
  }
  return revolve(profile, 'y', { segments: 32 });
}

/** Shield centre line with extra rings over the rolled lips at both ends. */
function withLipRings(run: readonly Vector3[], length: number): Vector3[] {
  const lip = d.shield.lipLength * 2;
  const fine = d.shield.lipLength / 3;
  const head = densify(cutPath(run, 0, lip), fine);
  const body = densify(cutPath(run, lip, length - lip), d.ringStep);
  const tail = densify(cutPath(run, length - lip, length), fine);
  return [...head, ...body.slice(1), ...tail.slice(1)];
}

/** Radius of a heat shield along its length: rolled lips at both ends. */
function shieldRadius(length: number): (t: number) => number {
  const lip = d.shield.lipLength / length;
  return (t) => {
    const edge = Math.min(t, 1 - t) / lip;
    if (edge >= 1) {
      return d.shield.radius;
    }
    return d.shield.radius + d.shield.lip * Math.sin(Math.min(edge, 1) * Math.PI);
  };
}

interface HeaderParts {
  flanges: Matrix4[];
  nuts: Matrix4[];
  studs: Matrix4[];
  collars: Matrix4[];
  clamps: Matrix4[];
}

function header(
  name: string,
  port: Vector3,
  direction: Vector3,
  spec: HeaderSpec,
  inlet: Vector3,
  shield: { from: number; before: number; clamps: readonly number[] },
  /** Coat of the pipe and its heat shield. */
  coat: MeshPhysicalMaterial,
  parent: Group,
  parts: HeaderParts,
): void {
  const { flange, points } = headerPath(port, direction, spec, inlet);
  mesh(name, sweep(points, { radius: d.headerRadius, radial: 24 }), coat, parent);

  /* Heat shield over the visible run, cut by distance from the flange and the inlet. */
  const total = pathLength(points);
  const run = cutPath(points, d.flange.pipeInset + shield.from, total - shield.before);
  const runLength = pathLength(run);
  mesh(
    `${name}-shield`,
    sweep(withLipRings(run, runLength), {
      radius: shieldRadius(runLength),
      radial: 28,
      caps: true,
    }),
    coat,
    parent,
  );
  for (const f of shield.clamps) {
    const { point, along } = frameAt(run, f * runLength);
    parts.clamps.push(framePlacement(point, along, OUT));
  }

  /* Flange plate on the boss face, ears up; nuts and studs on the ears. */
  parts.flanges.push(framePlacement(flange, direction, UP));
  const ear = UP.clone().addScaledVector(direction, -UP.dot(direction)).normalize();
  const face = flange.clone().addScaledVector(direction, d.flange.thickness);
  for (const side of [1, -1]) {
    const center = face.clone().addScaledVector(ear, side * d.flange.earSpan);
    parts.nuts.push(framePlacement(center, direction, ear, d.flange.nutSize));
    parts.studs.push(framePlacement(center, direction, ear));
  }
  parts.collars.push(framePlacement(face, direction, UP));
}

/**
 * Front and rear headers of the 2-into-2 exhaust on the right, as in the photo: 45 mm
 * black pipes leave the port bosses on the heads through two-stud flanges with a retaining
 * ring and heat rings, bend down past the engine and run back into the muffler inlets under
 * heat shields with rolled lips and band clamps. The front header, the slanted tube by the
 * forward peg in the hero view, is in the gloss black of the tank paint with its shield; the
 * rear one keeps the ceramic coat. Bike space.
 */
export function createExhaustHeaders(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'exhaust-headers';
  const parts: HeaderParts = { flanges: [], nuts: [], studs: [], collars: [], clamps: [] };
  header(
    'exhaust-header-front',
    LAYOUT.frontExhaustPort,
    LAYOUT.frontExhaustDirection,
    d.frontHeader,
    vec(d.lowerMuffler.from),
    d.shield.front,
    materials.paint,
    group,
    parts,
  );
  header(
    'exhaust-header-rear',
    LAYOUT.rearExhaustPort,
    LAYOUT.rearExhaustDirection,
    d.rearHeader,
    vec(d.upperMuffler.from),
    d.shield.rear,
    materials.ceramic,
    group,
    parts,
  );

  /* Lower header hanger: band clamp on the bare front header with a bolt and nut through
     its lug; a stamped bracket from the lug in to the oil pan — a level strap with a
     lightening slot and a tab bent down onto the pan ribs — on a rubber isolator, bolted
     through. */
  const h = d.hanger;
  const front = headerPath(
    LAYOUT.frontExhaustPort,
    LAYOUT.frontExhaustDirection,
    d.frontHeader,
    vec(d.lowerMuffler.from),
  ).points;
  const near = front.reduce((best, point) =>
    Math.abs(point.x - h.x) < Math.abs(best.x - h.x) ? point : best,
  );
  const index = front.indexOf(near);
  const along = at(front, Math.min(index + 1, front.length - 1))
    .clone()
    .sub(at(front, Math.max(index - 1, 0)))
    .normalize();
  const inward = new Vector3(0, 0, -1);
  instanced(
    'exhaust-hanger-clamp',
    bandClampGeometry(d.headerRadius, h.clamp.width, h.clamp.band, h.clamp.lug),
    materials.darkChrome,
    [framePlacement(near, along, inward)],
    group,
  );
  const lugCentre = near.clone().addScaledVector(inward, d.headerRadius + h.clamp.lug[0] / 2);
  const lugAxis = inward.clone().cross(along).normalize();
  const nuts: Matrix4[] = [1, -1].map((end) =>
    placement(
      lugCentre.clone().addScaledVector(lugAxis, (end * h.clamp.lug[2]) / 2),
      lugAxis.clone().multiplyScalar(end),
      h.lugBoltSize,
    ),
  );
  const panFace = ENGINE_DIMENSIONS.oilPan.halfDepth + ENGINE_DIMENSIONS.sump.ribs.out;
  const tabZ = panFace + h.isolator.thickness + h.strap.thickness / 2;
  const strapFrom = near.z - d.headerRadius - h.clamp.band - h.clamp.lug[0];
  const strapLength = strapFrom - (tabZ - h.strap.thickness / 2);
  const strapShape = roundedRect(h.strap.width, strapLength, h.strap.width * 0.3);
  strapShape.holes.push(
    new Path(
      roundedRect(h.strap.slot.width, h.strap.slot.length, h.strap.slot.width / 2)
        .getPoints()
        .reverse(),
    ),
  );
  const strap = mesh(
    'exhaust-hanger-strap',
    sideSlab(strapShape, h.strap.thickness / 2, h.strap.bevel),
    materials.gloss,
    group,
  );
  strap.rotation.x = -Math.PI / 2;
  strap.position.set(near.x, near.y, strapFrom - strapLength / 2);
  const tabTop = near.y + h.strap.thickness / 2;
  const tab = mesh(
    'exhaust-hanger-tab',
    sideSlab(
      roundedRect(h.strap.width, h.tab.drop, h.tab.corner, 0, -h.tab.drop / 2),
      h.strap.thickness / 2,
      h.strap.bevel,
      tabZ,
    ),
    materials.gloss,
    group,
  );
  tab.position.set(near.x, tabTop, 0);
  const tabBolt = new Vector3(near.x, tabTop - h.tab.boltDrop, 0);
  const isolator = mesh(
    'exhaust-hanger-isolator',
    revolve(
      [
        [0, 0],
        [h.isolator.radius, 0],
        [h.isolator.radius, h.isolator.thickness],
        [0, h.isolator.thickness],
      ],
      'z',
      { segments: 20 },
    ),
    materials.grip,
    group,
  );
  isolator.position.copy(tabBolt).setZ(panFace);
  instanced(
    'exhaust-hanger-bolts',
    buttonBoltGeometry(),
    materials.darkChrome,
    [
      placement(tabBolt.clone().setZ(tabZ + h.strap.thickness / 2), OUT, h.boltSize),
      placement(
        new Vector3(near.x, near.y + h.strap.thickness / 2, strapFrom - h.strap.lugBolt),
        UP,
        h.boltSize * 0.8,
      ),
    ],
    group,
  );
  instanced('exhaust-hanger-nuts', hexBoltGeometry(), materials.darkChrome, nuts, group);

  const { clamp } = d.shield;
  instanced('exhaust-flanges', flangeGeometry(), materials.darkChrome, parts.flanges, group);
  instanced('exhaust-flange-nuts', hexBoltGeometry(), materials.darkChrome, parts.nuts, group);
  const stud = new CylinderGeometry(0.0042, 0.0042, 0.016, 10);
  stud.translate(0, 0.008, 0);
  instanced('exhaust-flange-studs', stud, materials.steel, parts.studs, group);
  instanced('exhaust-heat-rings', collarGeometry(), materials.darkChrome, parts.collars, group);
  instanced(
    'exhaust-shield-clamps',
    bandClampGeometry(d.shield.radius + d.shield.lip * 0.2, clamp.width, clamp.band, clamp.housing),
    materials.darkChrome,
    parts.clamps,
    group,
  );
  return group;
}
