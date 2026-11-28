import { Group } from 'three';

/** Brakes group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createBrakes(): Group {
  const group = new Group();
  group.name = 'brakes';
  return group;
}
