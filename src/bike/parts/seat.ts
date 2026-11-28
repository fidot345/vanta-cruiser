import { Group } from 'three';

/** Seat group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createSeat(): Group {
  const group = new Group();
  group.name = 'seat';
  return group;
}
