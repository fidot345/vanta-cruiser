import { Group, Vector3, type Matrix4 } from 'three';
import { STARTER_DIMENSIONS } from '../../config/bike.ts';
import {
  buttonBoltGeometry,
  hexBoltGeometry,
  instanced,
  mesh,
  placement,
  revolve,
  ringProfile,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Electric starter on the right side, behind the rear cylinder above the gearbox: the
 * motor body runs across the bike (z) into the case, wrapped in a gloss side cover with a
 * domed end and a copper accent ring; the solenoid sits on top with its terminal posts and
 * the mounting flange is held by two bolts. Origin: crankshaft centre.
 */
export function createStarter(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'starter';
  const d = STARTER_DIMENSIONS;
  const [x, y] = d.center;

  const motor = mesh('starter-motor', revolve(d.motorProfile, 'z'), materials.satin, group);
  motor.position.set(x, y, d.z);
  const cover = mesh('starter-cover', revolve(d.coverProfile, 'z'), materials.gloss, group);
  cover.position.set(x, y, d.z);
  const ring = mesh(
    'starter-cover-accent',
    revolve(ringProfile(d.accent.inner, d.accent.outer, d.accent.from, d.accent.to), 'z', {
      segments: 48,
    }),
    materials.copper,
    group,
  );
  ring.position.set(x, y, d.z);

  const s = d.solenoid;
  const solenoid = mesh('starter-solenoid', revolve(s.profile, 'z'), materials.gloss, group);
  solenoid.position.set(x + s.offset[0], y + s.offset[1], d.z);
  const posts: Matrix4[] = s.posts.map(([px, py]) =>
    placement(
      new Vector3(x + s.offset[0] + px, y + s.offset[1] + py, d.z + s.capZ),
      new Vector3(0, 0, 1),
      s.postSize,
    ),
  );
  instanced('starter-terminals', hexBoltGeometry(), materials.copper, posts, group);

  const flange = d.flange;
  const bolts: Matrix4[] = flange.bolts.map(([bx, by]) =>
    placement(new Vector3(x + bx, y + by, d.z + flange.z), new Vector3(0, 0, 1), flange.boltSize),
  );
  instanced('starter-bolts', buttonBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
