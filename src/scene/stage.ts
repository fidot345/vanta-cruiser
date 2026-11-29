import { Fog, Mesh, MeshPhysicalMaterial, PlaneGeometry, Scene, type Texture } from 'three';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { disposeObject } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';

export interface Studio {
  scene: Scene;
  floor: Mesh;
  dispose: () => void;
}

/** Black studio: background and fog from the black token, a dark glossy floor that fades out. */
export function createStudio(colors: SceneColors, environment: Texture): Studio {
  const scene = new Scene();
  scene.background = colors.black.clone();
  scene.fog = new Fog(colors.black.getHex(), LIGHTING_CONFIG.fog.near, LIGHTING_CONFIG.fog.far);

  const { floor: floorConfig } = LIGHTING_CONFIG;
  const floor = new Mesh(
    new PlaneGeometry(floorConfig.size, floorConfig.size),
    new MeshPhysicalMaterial({
      color: colors.graphite,
      roughness: floorConfig.roughness,
      metalness: floorConfig.metalness,
      clearcoat: floorConfig.clearcoat,
      clearcoatRoughness: floorConfig.clearcoatRoughness,
      /* Set on the material (not only scene.environment) so envMapIntensity is honoured. */
      envMap: environment,
      envMapIntensity: floorConfig.envMapIntensity,
    }),
  );
  floor.name = 'floor';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  return {
    scene,
    floor,
    dispose: () => {
      disposeObject(floor);
    },
  };
}
