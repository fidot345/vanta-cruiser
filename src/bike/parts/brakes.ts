import { Group, type Vector3 } from 'three';
import { BRAKE_DIMENSIONS } from '../../config/bike.ts';
import { annularSector, mesh, ringShape, sideSlab } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

type BrakeSpec = (typeof BRAKE_DIMENSIONS)['front'] | (typeof BRAKE_DIMENSIONS)['rear'];

function createBrake(
  name: string,
  spec: BrakeSpec,
  axle: Vector3,
  materials: BikeMaterials,
): Group {
  const brake = new Group();
  brake.name = name;
  brake.position.copy(axle);

  const thickness = BRAKE_DIMENSIONS.discThickness;
  const discCenter = spec.offset + thickness / 2;
  mesh(
    `${name}-disc`,
    sideSlab(ringShape(spec.inner, spec.outer), thickness / 2, 0, discCenter),
    materials.matteBlack,
    brake,
  );

  const caliper = BRAKE_DIMENSIONS.caliper;
  const half = caliper.spanDeg / 2;
  mesh(
    `${name}-caliper`,
    sideSlab(
      annularSector(
        caliper.inner,
        caliper.outer,
        spec.caliperAngleDeg - half,
        spec.caliperAngleDeg + half,
      ),
      caliper.depth / 2,
      caliper.bevel,
      discCenter,
    ),
    materials.matteBlack,
    brake,
  );
  return brake;
}

/**
 * Single front disc and rear disc on the right side, each with its caliper.
 * Modelled in bike space around the axles. Perforation comes in stage 3.
 */
export function createBrakes(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'brakes';
  group.add(
    createBrake('brake-front', BRAKE_DIMENSIONS.front, LAYOUT.frontAxle, materials),
    createBrake('brake-rear', BRAKE_DIMENSIONS.rear, LAYOUT.rearAxle, materials),
  );
  return group;
}
