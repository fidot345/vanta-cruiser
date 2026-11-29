import { BoxGeometry, Group, Vector3, type Matrix4 } from 'three';
import { TANK_DIMENSIONS } from '../../config/bike.ts';
import { alignY, instanced, mesh, placement, revolve, ringProfile } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { TANK_TOP, tankSurface } from '../shared/tank.ts';

/**
 * Flush screw-in filler cap on the tank top: black-chrome cap with a raised centre and a
 * knurled rim, seated in a thin filler-neck flange. Tank frame (see tank.ts).
 */
export function createTankCap(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'tank-cap';
  const dims = TANK_DIMENSIONS.cap;
  const surface = tankSurface();

  const cap = new Group();
  cap.name = 'tank-cap-body';
  cap.position.copy(surface.pointAt(dims.at, TANK_TOP));
  alignY(cap, surface.normalAt(dims.at, TANK_TOP));
  group.add(cap);

  mesh('tank-cap-shell', revolve(dims.profile, 'y'), materials.darkChrome, cap);
  const { flange, knurl } = dims;
  mesh(
    'tank-cap-flange',
    revolve(ringProfile(flange.inner, flange.outer, flange.from, flange.to), 'y', {
      segments: 48,
    }),
    materials.darkChrome,
    cap,
  );
  const ridges: Matrix4[] = [];
  for (let k = 0; k < knurl.count; k += 1) {
    const angle = (k / knurl.count) * Math.PI * 2;
    ridges.push(
      placement(
        new Vector3(Math.cos(angle) * knurl.radius, knurl.y, Math.sin(angle) * knurl.radius),
        new Vector3(0, 1, 0),
        new Vector3(knurl.depth, knurl.height, knurl.width),
        -angle,
      ),
    );
  }
  instanced('tank-cap-knurl', new BoxGeometry(1, 1, 1), materials.darkChrome, ridges, cap);
  return group;
}
