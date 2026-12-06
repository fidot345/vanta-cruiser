import { Group, SpotLight } from 'three';
import { LIGHTING_CONFIG, type ShadowConfig, type SpotConfig } from '../config/lighting.ts';
import type { QualityPreset } from '../config/quality.ts';
import type { SceneColors } from '../core/tokens.ts';

export interface StudioLights {
  group: Group;
  key: SpotLight;
  top: SpotLight;
  fillRight: SpotLight;
  fillLeft: SpotLight;
  kicker: SpotLight;
  rimRight: SpotLight;
  /** Neutral accent lights on the left that outline the parts from behind. */
  accentLeftRear: SpotLight;
  accentLeftFront: SpotLight;
  /** Every light above, for what dims them all (the final screen). */
  spots: readonly SpotLight[];
  /** Shadow map size and the top light's shadow for the quality tier. */
  applyQuality: (preset: QualityPreset) => void;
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

function castShadow(light: SpotLight, config: ShadowConfig): void {
  light.castShadow = true;
  light.shadow.camera.near = config.near;
  light.shadow.camera.far = config.far;
  light.shadow.bias = config.bias;
  light.shadow.normalBias = config.normalBias;
  light.shadow.radius = config.radius;
}

/**
 * Soft neutral overhead key with shadows and a big soft top light straight over the bike
 * (with shadows on the tiers that afford them); neutral fills low on both sides and a
 * kicker behind (no shadows), plus a light-copper back light for the silhouette and two
 * neutral accent lights on the left (no shadows) that outline the parts in every view.
 */
export function createLights(colors: SceneColors): StudioLights {
  const group = new Group();
  group.name = 'studio-lights';

  const white = colors.text.getHex();
  const key = createSpot('key', white, LIGHTING_CONFIG.key);
  castShadow(key, LIGHTING_CONFIG.key.shadow);
  const top = createSpot('top', white, LIGHTING_CONFIG.top);
  castShadow(top, LIGHTING_CONFIG.top.shadow);
  const fillRight = createSpot('fill-right', white, LIGHTING_CONFIG.fillRight);
  const fillLeft = createSpot('fill-left', white, LIGHTING_CONFIG.fillLeft);
  const kicker = createSpot('kicker', white, LIGHTING_CONFIG.kicker);
  const rimRight = createSpot('rim-right', colors.copperLight.getHex(), LIGHTING_CONFIG.rimRight);
  const accentLeftRear = createSpot('accent-left-rear', white, LIGHTING_CONFIG.accentLeftRear);
  const accentLeftFront = createSpot('accent-left-front', white, LIGHTING_CONFIG.accentLeftFront);

  const spots = [key, top, fillRight, fillLeft, kicker, rimRight, accentLeftRear, accentLeftFront];
  for (const spot of spots) {
    group.add(spot, spot.target);
  }
  const shadowCasters = [key, top];

  /* Drops the shadow map; three.js allocates a new one at the next shadow pass. */
  const releaseShadowMap = (spot: SpotLight): void => {
    spot.shadow.map?.dispose();
    spot.shadow.map = null;
  };

  const applyQuality = (preset: QualityPreset): void => {
    if (top.castShadow !== preset.topLightShadow) {
      top.castShadow = preset.topLightShadow;
      releaseShadowMap(top);
    }
    const size = preset.shadowMapSize;
    for (const spot of shadowCasters) {
      if (spot.shadow.mapSize.x !== size) {
        spot.shadow.mapSize.set(size, size);
        releaseShadowMap(spot);
      }
    }
  };

  return {
    group,
    key,
    top,
    fillRight,
    fillLeft,
    kicker,
    rimRight,
    accentLeftRear,
    accentLeftFront,
    spots,
    applyQuality,
    dispose: () => {
      for (const spot of spots) {
        spot.dispose();
      }
      group.removeFromParent();
    },
  };
}
