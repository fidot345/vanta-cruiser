import { MeshPhysicalMaterial } from 'three';
import { BIKE_MATERIAL_CONFIG } from '../config/bike.ts';
import type { SceneColors } from '../core/tokens.ts';

/**
 * Temporary stage-2 material set: matte black for most metal, gloss lacquer for the tank,
 * copper for the pin stripe and wheel inserts, rubber, and a lit headlight lens.
 * One shared instance per id; the stage-3 library replaces these.
 */
export const BIKE_MATERIAL_IDS = ['matteBlack', 'glossBlack', 'copper', 'rubber', 'lens'] as const;

export type BikeMaterialId = (typeof BIKE_MATERIAL_IDS)[number];

export type BikeMaterials = Readonly<Record<BikeMaterialId, MeshPhysicalMaterial>> & {
  dispose: () => void;
};

export function createBikeMaterials(colors: SceneColors): BikeMaterials {
  const config = BIKE_MATERIAL_CONFIG;
  const set: Record<BikeMaterialId, MeshPhysicalMaterial> = {
    matteBlack: new MeshPhysicalMaterial({ color: colors.graphite, ...config.matteBlack }),
    glossBlack: new MeshPhysicalMaterial({ color: colors.black, ...config.glossBlack }),
    copper: new MeshPhysicalMaterial({ color: colors.copper, ...config.copper }),
    rubber: new MeshPhysicalMaterial({ color: colors.black, ...config.rubber }),
    lens: new MeshPhysicalMaterial({
      color: colors.black,
      emissive: colors.text,
      roughness: config.lens.roughness,
      metalness: config.lens.metalness,
      emissiveIntensity: config.lens.emissiveIntensity,
    }),
  };
  for (const id of BIKE_MATERIAL_IDS) {
    set[id].name = id;
  }
  return {
    ...set,
    dispose: () => {
      for (const id of BIKE_MATERIAL_IDS) {
        set[id].dispose();
      }
    },
  };
}
