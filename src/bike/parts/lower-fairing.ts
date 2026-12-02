import { Group, Matrix4, Vector3 } from 'three';
import { LOWER_FAIRING_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  at,
  buttonBoltGeometry,
  degToRad,
  densify,
  instanced,
  mesh,
  placement,
  roundedPolygon,
  roundedRect,
  sideSlab,
  sweep,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

const d = LOWER_FAIRING_DIMENSIONS;

/**
 * Tall deep gloss black lower fairing in front of the engine, as in the photo: it hangs from
 * the frame from just under the tank almost down to the footpeg line. Each side is two
 * facets: the vent face splayed back from a rounded nose, with four vertical vent slots cut
 * through it over a gloss black vent plate, and a narrow side face folded out along a
 * crease, which catches the studio strip light so the gloss and the edges read from the
 * camera of the photo.
 * Screws on the vent face, a tab to the down tube inside. Modelled in bike space.
 */
export function createLowerFairing(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'lower-fairing';
  const yaw = degToRad(d.splayDeg);
  const scale = 1 / Math.cos(yaw);
  /* Vent-face plane coordinates: x forward along the face (0 at the nose line), y up. */
  const local = ([x, y]: Pair): [number, number] => [(x - d.noseX) * scale, y];

  const creaseBottom = at(d.crease, 0);
  const creaseTop = at(d.crease, 1);
  const vent = roundedPolygon(
    [at(d.front, 0), at(d.front, 1), creaseTop, creaseBottom].map(local),
    d.ventCorners,
  );
  for (const [x, from, to] of d.vents.slots) {
    const [sx] = local([x, 0]);
    vent.holes.push(roundedRect(d.vents.width, to - from, d.vents.width / 2, sx, (from + to) / 2));
  }
  const side = roundedPolygon(
    [creaseBottom, creaseTop, at(d.rear, 1), at(d.rear, 0)].map(local),
    d.sideCorners,
  );

  /* The side face folds out about the crease line. */
  const [bx, by] = local(creaseBottom);
  const [tx, ty] = local(creaseTop);
  const axis = new Vector3(tx - bx, ty - by, 0).normalize();
  const fold = new Matrix4()
    .makeTranslation(bx, by, 0)
    .multiply(new Matrix4().makeRotationAxis(axis, degToRad(d.foldDeg)))
    .multiply(new Matrix4().makeTranslation(-bx, -by, 0));

  const ventFace = sideSlab(vent, d.thickness / 2, d.bevel);
  const sideFace = sideSlab(side, d.thickness / 2, d.bevel).applyMatrix4(fold);
  const plate = sideSlab(
    roundedPolygon(d.vents.plate.map(local), d.vents.plateCorner),
    d.vents.plateThickness / 2,
    0,
    -(d.thickness / 2 + d.vents.plateGap),
  );
  const tab = sideSlab(
    roundedRect(d.tab.length, d.tab.height, d.tab.height / 3),
    d.tab.thickness / 2,
    0.001,
  );

  /* Right side in the vent-face plane: x forward, y up, z out of the face. */
  const right = new Group();
  right.name = 'lower-fairing-right';
  right.matrix
    .makeBasis(
      new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)),
      new Vector3(0, 1, 0),
      new Vector3(Math.sin(yaw), 0, Math.cos(yaw)),
    )
    .setPosition(d.noseX, 0, d.noseHalfWidth);
  right.matrixAutoUpdate = false;
  mesh('lower-fairing-vent-face', ventFace, materials.deepGloss, right);
  mesh('lower-fairing-side-face', sideFace, materials.deepGloss, right);
  mesh('lower-fairing-vent-plate', plate, materials.deepGloss, right);
  instanced(
    'lower-fairing-screws',
    buttonBoltGeometry(),
    materials.darkChrome,
    d.screws.map((point) => {
      const [x, y] = local(point);
      return placement(new Vector3(x, y, d.thickness / 2), new Vector3(0, 0, 1), d.screwSize);
    }),
    right,
  );
  const [tabX, tabY] = local([d.tab.x, d.tab.y]);
  const tabMesh = mesh('lower-fairing-tab', tab, materials.gloss, right);
  tabMesh.position.set(tabX, tabY, -d.thickness / 2 - d.tab.thickness / 2);
  group.add(right);

  /* Left side: the right one mirrored across the centre plane. */
  const left = new Group();
  left.name = 'lower-fairing-left';
  left.matrix.copy(new Matrix4().makeScale(1, 1, -1).multiply(right.matrix));
  left.matrixAutoUpdate = false;
  for (const child of right.children) {
    left.add(child.clone());
  }
  group.add(left);

  /* Rounded nose joining both vent faces along the front edge. */
  mesh(
    'lower-fairing-nose',
    sweep(
      densify(
        [new Vector3(d.noseX, at(d.nose.span, 0), 0), new Vector3(d.noseX, at(d.nose.span, 1), 0)],
        0.02,
      ),
      {
        radius: d.nose.depth,
        radiusB: d.noseHalfWidth + d.thickness / 2,
        normalHint: new Vector3(1, 0, 0),
        radial: 32,
        caps: true,
      },
    ),
    materials.deepGloss,
    group,
  );
  return group;
}
