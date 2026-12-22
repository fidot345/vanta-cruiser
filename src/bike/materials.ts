import { AdditiveBlending, MeshPhysicalMaterial, Vector2, type Texture } from 'three';
import {
  BIKE_MATERIAL_CONFIG,
  BIKE_REFLECTIONS,
  CAST_GRAIN,
  LEATHER_GRAIN,
  TREAD,
  TYRES,
} from '../config/bike.ts';
import type { SceneColors } from '../core/tokens.ts';
import {
  createCastMaps,
  createLeatherMaps,
  createTreadMaps,
  type SurfaceMaps,
} from './textures.ts';
import { tyreSection } from './tyre.ts';

/**
 * Surface library from BRIEF section 2, one shared MeshPhysicalMaterial per surface:
 * gloss lacquer with clear coat (and its softer variant for long thin parts), the deep gloss
 * black of the clamps, mufflers, forward pegs, lower fairing, crankcase and gearbox side
 * cover, the polished black of the lower fairing's nose, gloss black powder coat, gloss black
 * cast covers and cases of the lower engine, black cast metal with a procedural sand-cast
 * grain, matte black, black chrome (and its softer variant for the levers),
 * copper, steel, the machined dark aluminium of the front wheel face (billet), tyre rubber
 * with a procedural tread, grip rubber, leather with a pebbled grain, black seat thread,
 * headlight glass, reflector, LED emitters and the red tail-light lens. Colours come from
 * tokens.css.
 */
export const BIKE_MATERIAL_IDS = [
  'paint',
  'lacquer',
  'deepGloss',
  'fairingNose',
  'gloss',
  'cast',
  'satin',
  'matte',
  'darkChrome',
  'leverChrome',
  'copper',
  'steel',
  'billet',
  'rubber',
  'grip',
  'leather',
  'thread',
  'glass',
  'reflector',
  'led',
  'lens',
] as const;

export type BikeMaterialId = (typeof BIKE_MATERIAL_IDS)[number];

export type BikeMaterials = Readonly<Record<BikeMaterialId, MeshPhysicalMaterial>> & {
  dispose: () => void;
};

/**
 * `environment` is the studio map; given directly to every surface so its own reflection
 * level (BIKE_REFLECTIONS) applies. Omitted in tests.
 */
export function createBikeMaterials(colors: SceneColors, environment?: Texture): BikeMaterials {
  const config = BIKE_MATERIAL_CONFIG;
  const section = tyreSection(TYRES.front);
  const tread: SurfaceMaps = createTreadMaps(section.length, section.circumference);
  tread.normal.repeat.set(TREAD.periods, 1);
  tread.occlusionRoughness.repeat.copy(tread.normal.repeat);
  const leather: SurfaceMaps = createLeatherMaps();
  /* Seat UVs are in metres; one texture tile covers LEATHER_GRAIN.tile. */
  leather.normal.repeat.set(1 / LEATHER_GRAIN.tile, 1 / LEATHER_GRAIN.tile);
  leather.occlusionRoughness.repeat.copy(leather.normal.repeat);
  const cast: SurfaceMaps = createCastMaps();
  cast.normal.repeat.set(CAST_GRAIN.repeat, CAST_GRAIN.repeat);
  cast.occlusionRoughness.repeat.copy(cast.normal.repeat);

  const {
    satin: satinConfig,
    rubber: rubberConfig,
    leather: leatherConfig,
    thread: threadConfig,
    led: ledConfig,
    lens: lensConfig,
  } = config;
  const set: Record<BikeMaterialId, MeshPhysicalMaterial> = {
    paint: new MeshPhysicalMaterial({ color: colors.black, ...config.paint }),
    lacquer: new MeshPhysicalMaterial({ color: colors.black, ...config.lacquer }),
    deepGloss: new MeshPhysicalMaterial({ color: colors.black, ...config.deepGloss }),
    fairingNose: new MeshPhysicalMaterial({ color: colors.black, ...config.fairingNose }),
    gloss: new MeshPhysicalMaterial({ color: colors.black, ...config.gloss }),
    cast: new MeshPhysicalMaterial({ color: colors.black, ...config.cast }),
    satin: new MeshPhysicalMaterial({
      color: colors.black,
      roughness: satinConfig.roughness,
      metalness: satinConfig.metalness,
      specularIntensity: satinConfig.specularIntensity,
      clearcoat: satinConfig.clearcoat,
      clearcoatRoughness: satinConfig.clearcoatRoughness,
      normalMap: cast.normal,
      normalScale: new Vector2(satinConfig.normalScale, satinConfig.normalScale),
      roughnessMap: cast.occlusionRoughness,
    }),
    matte: new MeshPhysicalMaterial({ color: colors.black, ...config.matte }),
    darkChrome: new MeshPhysicalMaterial({ color: colors.chromeDark, ...config.darkChrome }),
    leverChrome: new MeshPhysicalMaterial({ color: colors.chromeDark, ...config.leverChrome }),
    copper: new MeshPhysicalMaterial({ color: colors.copper, ...config.copper }),
    steel: new MeshPhysicalMaterial({ color: colors.steel, ...config.steel }),
    billet: new MeshPhysicalMaterial({ color: colors.chromeDark, ...config.billet }),
    rubber: new MeshPhysicalMaterial({
      color: colors.graphite,
      roughness: rubberConfig.roughness,
      metalness: rubberConfig.metalness,
      specularIntensity: rubberConfig.specularIntensity,
      normalMap: tread.normal,
      normalScale: new Vector2(rubberConfig.normalScale, rubberConfig.normalScale),
      roughnessMap: tread.occlusionRoughness,
      aoMap: tread.occlusionRoughness,
      aoMapIntensity: rubberConfig.aoMapIntensity,
    }),
    grip: new MeshPhysicalMaterial({ color: colors.black, ...config.grip }),
    leather: new MeshPhysicalMaterial({
      color: colors.black,
      roughness: leatherConfig.roughness,
      metalness: leatherConfig.metalness,
      sheen: leatherConfig.sheen,
      sheenColor: colors.graphite,
      sheenRoughness: leatherConfig.sheenRoughness,
      clearcoat: leatherConfig.clearcoat,
      clearcoatRoughness: leatherConfig.clearcoatRoughness,
      normalMap: leather.normal,
      normalScale: new Vector2(leatherConfig.normalScale, leatherConfig.normalScale),
      roughnessMap: leather.occlusionRoughness,
    }),
    thread: new MeshPhysicalMaterial({
      color: colors.black,
      roughness: threadConfig.roughness,
      metalness: threadConfig.metalness,
      sheen: threadConfig.sheen,
      sheenColor: colors.graphite,
      sheenRoughness: threadConfig.sheenRoughness,
    }),
    glass: new MeshPhysicalMaterial({
      color: colors.black,
      ...config.glass,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
    reflector: new MeshPhysicalMaterial({ color: colors.chromeDark, ...config.reflector }),
    led: new MeshPhysicalMaterial({
      color: colors.black,
      emissive: colors.text,
      roughness: ledConfig.roughness,
      metalness: ledConfig.metalness,
      emissiveIntensity: ledConfig.emissiveIntensity,
    }),
    lens: new MeshPhysicalMaterial({
      color: colors.signalRed,
      emissive: colors.signalRed,
      roughness: lensConfig.roughness,
      metalness: lensConfig.metalness,
      clearcoat: lensConfig.clearcoat,
      clearcoatRoughness: lensConfig.clearcoatRoughness,
      emissiveIntensity: lensConfig.emissiveIntensity,
    }),
  };
  for (const id of BIKE_MATERIAL_IDS) {
    set[id].name = id;
    if (environment !== undefined) {
      set[id].envMap = environment;
      set[id].envMapIntensity = BIKE_REFLECTIONS[id];
    }
  }
  return {
    ...set,
    dispose: () => {
      for (const id of BIKE_MATERIAL_IDS) {
        set[id].dispose();
      }
      tread.dispose();
      leather.dispose();
      cast.dispose();
    },
  };
}
