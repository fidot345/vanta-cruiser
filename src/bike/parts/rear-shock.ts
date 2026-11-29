import { Group, Vector3 } from 'three';
import { REAR_SHOCK_DIMENSIONS } from '../../config/bike.ts';
import {
  alignY,
  barProfile,
  mesh,
  revolve,
  ringProfile,
  smoothPath,
  sweep,
  vec,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';

/**
 * Hidden coil-over monoshock under the seat: damper body with its rod, the coil spring
 * between two seats, mounting eyes at both ends, and the hydraulic preload adjuster knob
 * on the left with its hose. Modelled in bike space.
 */
export function createRearShock(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'rear-shock';
  const d = REAR_SHOCK_DIMENSIONS;
  const from = vec(d.from);
  const axis = vec(d.to).sub(from);
  const length = axis.length();

  /* Damper parts along the shock axis (local +y from the lower eye). */
  const shock = new Group();
  shock.name = 'rear-shock-body';
  shock.position.copy(from);
  alignY(shock, axis);
  group.add(shock);
  const along = (profile: readonly (readonly [number, number])[]): [number, number][] =>
    profile.map(([radius, t]) => [radius, t * length]);
  mesh('rear-shock-damper', revolve(along(d.damper), 'y'), materials.satin, shock);
  mesh('rear-shock-rod', revolve(along(d.rod), 'y', { segments: 16 }), materials.darkChrome, shock);
  for (const t of d.seats.at) {
    const seat = mesh(
      'rear-shock-seat',
      revolve(ringProfile(d.seats.inner, d.seats.outer, 0, d.seats.thickness), 'y'),
      materials.gloss,
      shock,
    );
    seat.position.y = t * length;
  }
  const coil = d.spring;
  const turns = coil.turns;
  const helix: Vector3[] = [];
  const steps = turns * 24;
  for (let k = 0; k <= steps; k += 1) {
    const angle = (k / steps) * turns * Math.PI * 2;
    const y = (coil.from + ((coil.to - coil.from) * k) / steps) * length;
    helix.push(new Vector3(Math.cos(angle) * coil.radius, y, Math.sin(angle) * coil.radius));
  }
  mesh('rear-shock-spring', sweep(helix, { radius: coil.wire, radial: 8 }), materials.gloss, shock);

  const eye = revolve(barProfile(d.eye.radius, d.eye.halfWidth), 'z', { segments: 20 });
  for (const end of [from, vec(d.to)]) {
    const mount = mesh('rear-shock-eye', eye, materials.satin, group);
    mount.position.copy(end);
  }

  const knob = mesh(
    'rear-shock-adjuster',
    revolve(d.adjuster.profile, 'z'),
    materials.darkChrome,
    group,
  );
  knob.position.copy(vec(d.adjuster.at));
  knob.scale.z = -1;
  const hose = smoothPath(d.adjuster.hose.map(vec), 200);
  mesh(
    'rear-shock-hose',
    sweep(hose, { radius: d.adjuster.hoseRadius, radial: 8 }),
    materials.grip,
    group,
  );
  return group;
}
