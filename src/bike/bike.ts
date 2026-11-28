import { Group, type Texture } from 'three';
import { disposeGeometries } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';
import { PART_IDS, placePart, type PartId } from './assembly.ts';
import { createBikeMaterials, type BikeMaterials } from './materials.ts';
import { createBrakes } from './parts/brakes.ts';
import { createEngine } from './parts/engine.ts';
import { createExhaust } from './parts/exhaust.ts';
import { createFork } from './parts/fork.ts';
import { createFrame } from './parts/frame.ts';
import { createHandlebars } from './parts/handlebars.ts';
import { createHeadlight } from './parts/headlight.ts';
import { createSeat } from './parts/seat.ts';
import { createTank } from './parts/tank.ts';
import { createWheels } from './parts/wheels.ts';

const BUILDERS: Readonly<Record<PartId, (materials: BikeMaterials) => Group>> = {
  engine: createEngine,
  wheels: createWheels,
  fork: createFork,
  tank: createTank,
  exhaust: createExhaust,
  handlebars: createHandlebars,
  headlight: createHeadlight,
  seat: createSeat,
  brakes: createBrakes,
  frame: createFrame,
};

export interface Bike {
  group: Group;
  parts: Readonly<Record<PartId, Group>>;
  materials: BikeMaterials;
  dispose: () => void;
}

/** Builds every part group, places it at its assembled pose and returns the whole bike. */
export function createBike(colors: SceneColors, environment?: Texture): Bike {
  const materials = createBikeMaterials(colors, environment);
  const group = new Group();
  group.name = 'vanta-cruiser';

  const parts = {} as Record<PartId, Group>;
  for (const id of PART_IDS) {
    const part = BUILDERS[id](materials);
    placePart(part, id);
    group.add(part);
    parts[id] = part;
  }

  return {
    group,
    parts,
    materials,
    dispose: () => {
      disposeGeometries(group);
      materials.dispose();
      group.removeFromParent();
    },
  };
}
