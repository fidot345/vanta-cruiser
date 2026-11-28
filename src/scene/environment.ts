import { PMREMGenerator, type Texture, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LIGHTING_CONFIG } from '../config/lighting.ts';

export interface StudioEnvironment {
  texture: Texture;
  intensity: number;
  dispose: () => void;
}

/**
 * Image-based lighting generated in code (no HDRI download): RoomEnvironment
 * prefiltered through PMREM. Kept dim so the copper rim lights stay dominant.
 */
export function createEnvironment(renderer: WebGLRenderer): StudioEnvironment {
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const target = pmrem.fromScene(room, LIGHTING_CONFIG.environment.sigma);
  room.dispose();
  pmrem.dispose();
  return {
    texture: target.texture,
    intensity: LIGHTING_CONFIG.environment.intensity,
    dispose: () => {
      target.dispose();
    },
  };
}
