import { Group } from 'three';

/** Handlebars group. Geometry is built in stages 2–3 (see docs/BRIEF.md, section 2). */
export function createHandlebars(): Group {
  const group = new Group();
  group.name = 'handlebars';
  return group;
}
