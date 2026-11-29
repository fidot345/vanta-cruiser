import { Group, type Texture } from 'three';
import { disposeGeometries } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';
import { explodeObject, placeObject } from './assembly.ts';
import { createBikeMaterials, type BikeMaterials } from './materials.ts';
import { GROUP_IDS, type GroupId, type ObjectId } from './object-ids.ts';
import { BIKE_OBJECTS } from './objects.ts';

export interface Bike {
  group: Group;
  /** The ten large nodes (nine labelled groups and the frame), each at the origin. */
  groups: Readonly<Record<GroupId, Group>>;
  /** Object nodes at their assembly points; their children are the part modules. */
  objects: Readonly<Record<ObjectId, Group>>;
  materials: BikeMaterials;
  /** Static exploded view: 0 assembled, 1 fully exploded. */
  setExplode: (amount: number) => void;
  dispose: () => void;
}

/** Builds every object, places it at its assembled pose and returns the whole bike. */
export function createBike(colors: SceneColors, environment?: Texture): Bike {
  const materials = createBikeMaterials(colors, environment);
  const group = new Group();
  group.name = 'vanta-cruiser';

  const groups = {} as Record<GroupId, Group>;
  for (const id of GROUP_IDS) {
    const node = new Group();
    node.name = id;
    group.add(node);
    groups[id] = node;
  }

  const objects = {} as Record<ObjectId, Group>;
  for (const definition of BIKE_OBJECTS) {
    const node = new Group();
    node.name = definition.id;
    node.userData = { objectId: definition.id, group: definition.group };
    const model = definition.create(materials);
    placeObject(node, model, definition.id);
    node.add(model);
    groups[definition.group].add(node);
    objects[definition.id] = node;
  }

  return {
    group,
    groups,
    objects,
    materials,
    setExplode: (amount) => {
      for (const definition of BIKE_OBJECTS) {
        explodeObject(objects[definition.id], definition.id, amount);
      }
    },
    dispose: () => {
      disposeGeometries(group);
      materials.dispose();
      group.removeFromParent();
    },
  };
}
