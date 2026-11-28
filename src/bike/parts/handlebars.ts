import { Group, Vector3 } from 'three';
import { HANDLEBAR_DIMENSIONS, type Pair, type Triple } from '../../config/bike.ts';
import { alignY, barProfile, mesh, mirrorZ, revolve, tube, vec } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Ape-hanger bar on two risers with grips, switch housings, levers and mirrors.
 * Origin: top of the upper clamp on the steering axis; axes are bike axes.
 */
export function createHandlebars(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'handlebars';
  const dims = HANDLEBAR_DIMENSIONS;
  const riserTop = new Vector3(0, dims.riser.height, 0);

  const riser = revolve(barProfile(dims.riser.radius, dims.riser.height / 2), 'y');
  for (const side of [1, -1]) {
    const post = mesh('handlebar-riser', riser, materials.matteBlack, group);
    post.position.set(0, dims.riser.height / 2, side * dims.riser.halfSpacing);
  }

  const right = dims.barPath.map((point) => vec(point).add(riserTop));
  const left = right.slice(1).reverse().map(mirrorZ);
  mesh('handlebar-bar', tube([...left, ...right], dims.barRadius), materials.matteBlack, group);

  const gripProfile: Pair[] = [
    [0, 0],
    [dims.grip.radius, 0],
    [dims.grip.radius, dims.grip.length - dims.grip.flange * 2],
    [dims.grip.endRadius, dims.grip.length - dims.grip.flange],
    [dims.grip.endRadius, dims.grip.length],
    [0, dims.grip.length],
  ];
  const grip = revolve(gripProfile, 'y');
  const housing = revolve(
    barProfile(dims.switchHousing.radius, dims.switchHousing.length / 2),
    'y',
  );
  const mirrorHead = revolve(
    [
      [0, -dims.mirror.headDepth / 2],
      [dims.mirror.headRadius * dims.mirror.faceFraction, -dims.mirror.headDepth / 2],
      [dims.mirror.headRadius, 0],
      [dims.mirror.headRadius * dims.mirror.faceFraction, dims.mirror.headDepth / 2],
      [0, dims.mirror.headDepth / 2],
    ],
    'x',
  );

  const end = right[right.length - 1];
  const beforeEnd = right[right.length - 2];
  if (end === undefined || beforeEnd === undefined) {
    throw new Error('handlebar path needs at least two points');
  }

  for (const side of [1, -1]) {
    const flip = (point: Vector3): Vector3 => (side > 0 ? point : mirrorZ(point));
    const tip = flip(end);
    const direction = flip(end.clone().sub(beforeEnd)).normalize();
    const gripStart = tip.clone().addScaledVector(direction, -dims.grip.length);

    const gripMesh = mesh('handlebar-grip', grip, materials.rubber, group);
    gripMesh.position.copy(gripStart);
    alignY(gripMesh, direction);

    const housingCenter = gripStart
      .clone()
      .addScaledVector(direction, -dims.switchHousing.length / 2);
    const housingMesh = mesh('handlebar-switch', housing, materials.matteBlack, group);
    housingMesh.position.copy(housingCenter);
    alignY(housingMesh, direction);

    const offset = (point: Triple): Vector3 => gripStart.clone().add(flip(vec(point)));
    mesh(
      'handlebar-lever',
      tube(
        [offset(dims.lever.pivot), offset(dims.lever.mid), offset(dims.lever.tip)],
        dims.lever.radius,
      ),
      materials.matteBlack,
      group,
    );

    const stalk = dims.mirror.stalk.map((point) => housingCenter.clone().add(flip(vec(point))));
    mesh(
      'handlebar-mirror-stalk',
      tube(stalk, dims.mirror.stalkRadius),
      materials.matteBlack,
      group,
    );
    const head = mesh('handlebar-mirror', mirrorHead, materials.matteBlack, group);
    head.position.copy(stalk[stalk.length - 1] ?? housingCenter);
    head.scale.set(1, 1, dims.mirror.headStretch);
  }
  return group;
}
