import { Group, Vector3, type Matrix4 } from 'three';
import { STARTER_DIMENSIONS, type Pair } from '../../config/bike.ts';
import {
  at,
  hexBoltGeometry,
  instanced,
  mesh,
  placement,
  revolve,
  ringProfile,
  smoothPath,
  sweep,
  vec,
  washerBoltGeometry,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Electric starter on the right side, behind the rear cylinder above the gearbox: the
 * motor body runs across the bike (z) into the case, wrapped in a gloss side cover with a
 * domed end, two grooves and a copper accent ring; the solenoid sits on top with its
 * terminal posts, the battery cable leaves the first post through a rubber boot, and the
 * mounting flange is held by two screws with washers. Origin: crankshaft centre.
 */
export function createStarter(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'starter';
  const d = STARTER_DIMENSIONS;
  const [x, y] = d.center;

  const motor = mesh('starter-motor', revolve(d.motorProfile, 'z'), materials.satin, group);
  motor.position.set(x, y, d.z);

  /* Cover with two grooves cut round its body. */
  const coverRadius = at(d.coverProfile, 2)[0];
  const grooved: Pair[] = [];
  for (const point of d.coverProfile) {
    grooved.push(point);
    if (point === at(d.coverProfile, 2)) {
      for (const z of d.grooves.at) {
        grooved.push(
          [coverRadius, z - d.grooves.width / 2],
          [coverRadius - d.grooves.depth, z - d.grooves.width / 2],
          [coverRadius - d.grooves.depth, z + d.grooves.width / 2],
          [coverRadius, z + d.grooves.width / 2],
        );
      }
    }
  }
  const cover = mesh('starter-cover', revolve(grooved, 'z'), materials.gloss, group);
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

  /* Battery cable: boot on the first post, then back and inboard behind the starter. */
  const [px, py] = at(s.posts, 0);
  const post = new Vector3(x + s.offset[0] + px, y + s.offset[1] + py, d.z + s.capZ);
  const boot = mesh('starter-cable-boot', revolve(d.cable.boot, 'z'), materials.grip, group);
  boot.position.copy(post);
  const path = smoothPath(
    d.cable.points.map((offset) => vec(offset).add(post)),
    200,
  );
  mesh('starter-cable', sweep(path, { radius: d.cable.radius, radial: 10 }), materials.grip, group);

  const flange = d.flange;
  const bolts: Matrix4[] = flange.bolts.map(([bx, by]) =>
    placement(new Vector3(x + bx, y + by, d.z + flange.z), new Vector3(0, 0, 1), flange.boltSize),
  );
  instanced('starter-bolts', washerBoltGeometry(), materials.darkChrome, bolts, group);
  return group;
}
