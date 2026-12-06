import { Color, Fog, Mesh, MeshPhysicalMaterial, PlaneGeometry, Scene, type Texture } from 'three';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { disposeObject } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';

export interface Studio {
  scene: Scene;
  floor: Mesh<PlaneGeometry, MeshPhysicalMaterial>;
  /**
   * Sets the studio's tone in linear scene light (the backdrop, src/scene/backdrop.ts): the
   * background, the fog and the floor's own faint glow, so the unlit floor and the far floor
   * meet the backdrop in the same tone.
   */
  setTone: (tone: Color) => void;
  dispose: () => void;
}

/** Studio: background and fog in the backdrop tone, a dark glossy floor that fades out. */
export function createStudio(colors: SceneColors, environment: Texture): Studio {
  const scene = new Scene();
  const background = new Color();
  scene.background = background;
  const fog = new Fog(new Color(), LIGHTING_CONFIG.fog.near, LIGHTING_CONFIG.fog.far);
  scene.fog = fog;

  const { floor: floorConfig } = LIGHTING_CONFIG;
  const floorMaterial = new MeshPhysicalMaterial({
    color: colors.graphite,
    roughness: floorConfig.roughness,
    metalness: floorConfig.metalness,
    clearcoat: floorConfig.clearcoat,
    clearcoatRoughness: floorConfig.clearcoatRoughness,
    /* Set on the material (not only scene.environment) so envMapIntensity is honoured. */
    envMap: environment,
    envMapIntensity: floorConfig.envMapIntensity,
  });
  const floor = new Mesh(new PlaneGeometry(floorConfig.size, floorConfig.size), floorMaterial);
  floor.name = 'floor';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  return {
    scene,
    floor,
    setTone: (tone) => {
      background.copy(tone);
      fog.color.copy(tone);
      floorMaterial.emissive.copy(tone);
    },
    dispose: () => {
      disposeObject(floor);
    },
  };
}
