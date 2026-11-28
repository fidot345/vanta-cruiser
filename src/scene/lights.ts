import { Group, SpotLight } from 'three';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import type { SceneColors } from '../core/tokens.ts';

export interface StudioLights {
  group: Group;
  key: SpotLight;
  rimLeft: SpotLight;
  rimRight: SpotLight;
  setShadowMapSize: (size: number) => void;
  dispose: () => void;
}

function createSpot(
  name: string,
  colorHex: number,
  config:
    typeof LIGHTING_CONFIG.key | typeof LIGHTING_CONFIG.rimLeft | typeof LIGHTING_CONFIG.rimRight,
): SpotLight {
  const light = new SpotLight(
    colorHex,
    config.intensity,
    config.distance,
    config.angle,
    config.penumbra,
    config.decay,
  );
  light.name = name;
  light.position.set(config.position.x, config.position.y, config.position.z);
  light.target.position.set(config.target.x, config.target.y, config.target.z);
  return light;
}

/** Soft neutral overhead key with shadows plus two copper back lights for the silhouette. */
export function createLights(colors: SceneColors): StudioLights {
  const group = new Group();
  group.name = 'studio-lights';

  const { key: keyConfig } = LIGHTING_CONFIG;
  const key = createSpot('key', colors.text.getHex(), keyConfig);
  key.castShadow = true;
  key.shadow.camera.near = keyConfig.shadow.near;
  key.shadow.camera.far = keyConfig.shadow.far;
  key.shadow.bias = keyConfig.shadow.bias;
  key.shadow.normalBias = keyConfig.shadow.normalBias;
  key.shadow.radius = keyConfig.shadow.radius;

  const rimLeft = createSpot('rim-left', colors.copper.getHex(), LIGHTING_CONFIG.rimLeft);
  const rimRight = createSpot('rim-right', colors.copperLight.getHex(), LIGHTING_CONFIG.rimRight);

  group.add(key, key.target, rimLeft, rimLeft.target, rimRight, rimRight.target);

  const setShadowMapSize = (size: number): void => {
    if (key.shadow.mapSize.x === size) {
      return;
    }
    key.shadow.mapSize.set(size, size);
    key.shadow.map?.dispose();
    key.shadow.map = null;
  };

  return {
    group,
    key,
    rimLeft,
    rimRight,
    setShadowMapSize,
    dispose: () => {
      key.dispose();
      rimLeft.dispose();
      rimRight.dispose();
      group.removeFromParent();
    },
  };
}
