import { Group } from 'three';

/** Wheels group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createWheels(): Group {
  const group = new Group();
  group.name = 'wheels';
  return group;
}
