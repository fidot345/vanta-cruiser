import { Group, Matrix4, Vector3, type BufferGeometry } from 'three';
import { ENGINE_DIMENSIONS } from '../../config/bike.ts';
import { buttonBoltGeometry, instanced, mesh, placement, plate, roundedRect } from '../geometry.ts';
import { LAYOUT } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

const d = ENGINE_DIMENSIONS;

/** Copper strip round the bottom edge of a rocker box. */
function rockerAccentGeometry(): BufferGeometry {
  const { lengthX, widthZ, corner } = d.rocker;
  const a = d.rockerAccent;
  const outer = roundedRect(lengthX + a.inset * 2, widthZ + a.inset * 2, corner + a.inset);
  outer.holes.push(roundedRect(lengthX - a.width, widthZ - a.width, corner - a.width / 2));
  return plate(outer, a.height, 0.0015);
}

/**
 * Both cylinder heads with their covers, as in the photo: satin head cores, gloss rocker
 * boxes edged in copper and the cover screws on top of each box (one instanced draw).
 * Origin: crankshaft centre; each head is turned to its cylinder's tilt.
 */
export function createCylinderHeads(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'cylinder-heads';
  const { head, rocker, rockerBolts } = d;
  const headGeometry = plate(
    roundedRect(head.lengthX, head.widthZ, head.corner),
    head.height,
    head.bevel,
  );
  headGeometry.translate(0, head.base, 0);
  const rockerGeometry = plate(
    roundedRect(rocker.lengthX, rocker.widthZ, rocker.corner),
    rocker.height,
    rocker.bevel,
  );
  rockerGeometry.translate(0, rocker.base, 0);
  const accentGeometry = rockerAccentGeometry();
  accentGeometry.translate(0, rocker.base, 0);

  const bolts: Matrix4[] = [];
  for (const [name, tilt] of [
    ['front', LAYOUT.frontCylinderTilt],
    ['rear', LAYOUT.rearCylinderTilt],
  ] as const) {
    const cylinder = new Group();
    cylinder.name = `engine-cylinder-${name}`;
    cylinder.rotation.z = tilt;
    mesh(`engine-head-${name}`, headGeometry, materials.satin, cylinder);
    mesh(`engine-rocker-${name}`, rockerGeometry, materials.gloss, cylinder);
    mesh(`engine-rocker-accent-${name}`, accentGeometry, materials.copper, cylinder);
    group.add(cylinder);

    const spin = new Matrix4().makeRotationZ(tilt);
    for (const [x, z] of rockerBolts.positions) {
      bolts.push(
        spin
          .clone()
          .multiply(
            placement(
              new Vector3(x, rocker.base + rocker.height - rockerBolts.sink, z),
              new Vector3(0, 1, 0),
              rockerBolts.size,
            ),
          ),
      );
    }
  }
  instanced('engine-rocker-bolts', buttonBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
