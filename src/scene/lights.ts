import { Group, SpotLight } from 'three';
import { LIGHTING_CONFIG, type SpotConfig } from '../config/lighting.ts';
import type { SceneColors } from '../core/tokens.ts';

export interface StudioLights {
  group: Group;
  key: SpotLight;
  fillRight: SpotLight;
  fillLeft: SpotLight;
  kicker: SpotLight;
  rimLeft: SpotLight;
  rimRight: SpotLight;
  setShadowMapSize: (size: number) => void;
  dispose: () => void;
}

function createSpot(name: string, colorHex: number, config: SpotConfig): SpotLight {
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

/**
 * Soft neutral overhead key with shadows, neutral fills low on both sides and a kicker
 * behind (no shadows), plus two copper back lights for the silhouette.
 */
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

  const white = colors.text.getHex();
  const fillRight = createSpot('fill-right', white, LIGHTING_CONFIG.fillRight);
  const fillLeft = createSpot('fill-left', white, LIGHTING_CONFIG.fillLeft);
  const kicker = createSpot('kicker', white, LIGHTING_CONFIG.kicker);
  const rimLeft = createSpot('rim-left', colors.copper.getHex(), LIGHTING_CONFIG.rimLeft);
  const rimRight = createSpot('rim-right', colors.copperLight.getHex(), LIGHTING_CONFIG.rimRight);

  const spots = [key, fillRight, fillLeft, kicker, rimLeft, rimRight];
  for (const spot of spots) {
    group.add(spot, spot.target);
  }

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
    fillRight,
    fillLeft,
    kicker,
    rimLeft,
    rimRight,
    setShadowMapSize,
    dispose: () => {
      for (const spot of spots) {
        spot.dispose();
      }
      group.removeFromParent();
    },
  };
}
