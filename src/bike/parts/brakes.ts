import type { Matrix4 } from 'three';
import { Group, Path, Shape, Vector3 } from 'three';
import { BRAKE_DIMENSIONS } from '../../config/bike.ts';
import {
  annularSector,
  buttonBoltGeometry,
  degToRad,
  hexBoltGeometry,
  instanced,
  mesh,
  placement,
  sideSlab,
} from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

type BrakeSpec = (typeof BRAKE_DIMENSIONS)['front'] | (typeof BRAKE_DIMENSIONS)['rear'];

const d = BRAKE_DIMENSIONS;

/** Rotor ring with staggered perforation rows. */
function rotorShape(spec: BrakeSpec): Shape {
  const shape = new Shape();
  shape.absarc(0, 0, spec.outer, 0, Math.PI * 2, false);
  const bore = new Path();
  bore.absarc(0, 0, spec.inner, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  for (const row of d.holes) {
    for (let k = 0; k < row.count; k += 1) {
      const angle = ((k + row.phase) / row.count) * Math.PI * 2;
      const hole = new Path();
      hole.absarc(
        Math.cos(angle) * row.radius,
        Math.sin(angle) * row.radius,
        row.size,
        0,
        Math.PI * 2,
        true,
      );
      shape.holes.push(hole);
    }
  }
  return shape;
}

/** Spider carrier: hub ring and spokes out to the bobbin circle. */
function carrierShape(): Shape {
  const c = d.carrier;
  const shape = new Shape();
  shape.absarc(0, 0, d.bobbins.radius + 0.006, 0, Math.PI * 2, false);
  const bore = new Path();
  bore.absarc(0, 0, c.bore, 0, Math.PI * 2, true);
  shape.holes.push(bore);
  const pitch = 360 / c.spokes;
  for (let k = 0; k < c.spokes; k += 1) {
    const from = k * pitch + c.spokeDeg / 2;
    const to = (k + 1) * pitch - c.spokeDeg / 2;
    const window = new Path(annularSector(c.windowInner, c.windowOuter, from, to).getPoints(12));
    shape.holes.push(window);
  }
  return shape;
}

function createBrake(
  name: string,
  spec: BrakeSpec,
  axle: Vector3,
  materials: BikeMaterials,
): Group {
  const brake = new Group();
  brake.name = name;
  brake.position.copy(axle);
  const side = Math.sign(spec.offset);
  const half = d.discThickness / 2;

  mesh(`${name}-rotor`, sideSlab(rotorShape(spec), half, 0, spec.offset), materials.steel, brake);
  mesh(
    `${name}-carrier`,
    sideSlab(carrierShape(), d.carrier.thickness / 2, 0.0015, spec.offset - side * 0.004),
    materials.gloss,
    brake,
  );
  const bobbins: Matrix4[] = [];
  for (let k = 0; k < d.bobbins.count; k += 1) {
    const angle = (k / d.bobbins.count) * Math.PI * 2;
    bobbins.push(
      placement(
        new Vector3(
          Math.cos(angle) * d.bobbins.radius,
          Math.sin(angle) * d.bobbins.radius,
          spec.offset + side * half,
        ),
        new Vector3(0, 0, side),
        d.bobbins.size,
      ),
    );
  }
  instanced(`${name}-bobbins`, buttonBoltGeometry(), materials.darkChrome, bobbins, brake);

  /* Caliper: outer and inner halves round the disc band, bridged over the rim. */
  const c = d.caliper;
  const fromDeg = spec.caliperAngleDeg - c.spanDeg / 2;
  const toDeg = spec.caliperAngleDeg + c.spanDeg / 2;
  const body = annularSector(c.inner, c.outer, fromDeg, toDeg);
  const outerZ = spec.offset + side * (half + c.gap + c.outerDepth / 2);
  const innerZ = spec.offset - side * (half + c.gap + c.innerDepth / 2);
  mesh(
    `${name}-caliper-outer`,
    sideSlab(body, c.outerDepth / 2, c.bevel, outerZ),
    materials.gloss,
    brake,
  );
  mesh(
    `${name}-caliper-inner`,
    sideSlab(body, c.innerDepth / 2, c.bevel * 0.7, innerZ),
    materials.gloss,
    brake,
  );
  const bridgeDepth = c.outerDepth + c.innerDepth + 2 * (half + c.gap);
  const bridgeCenter = spec.offset + side * ((c.outerDepth - c.innerDepth) / 2);
  mesh(
    `${name}-caliper-bridge`,
    sideSlab(
      annularSector(spec.outer + 0.002, c.outer, fromDeg + 4, toDeg - 4),
      bridgeDepth / 2,
      0.004,
      bridgeCenter,
    ),
    materials.gloss,
    brake,
  );
  const bolts: Matrix4[] = [];
  for (const deg of [fromDeg + 9, toDeg - 9]) {
    const angle = degToRad(deg);
    const r = (c.inner + spec.outer) / 2 + 0.012;
    bolts.push(
      placement(
        new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, outerZ + side * (c.outerDepth / 2)),
        new Vector3(0, 0, side),
        0.016,
      ),
    );
  }
  instanced(`${name}-caliper-bolts`, hexBoltGeometry(), materials.darkChrome, bolts, brake);
  return brake;
}

/**
 * Floating perforated discs (steel rotor, gloss spider carrier, bobbins) with 4-piston
 * calipers: front on the left, rear on the right. Modelled in bike space round the axles.
 */
export function createBrakes(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'brakes';
  group.add(
    createBrake('brake-front', d.front, LAYOUT.frontAxle, materials),
    createBrake('brake-rear', d.rear, LAYOUT.rearAxle, materials),
  );
  return group;
}
