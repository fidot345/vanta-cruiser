import {
  Color,
  Fog,
  Mesh,
  MeshPhysicalMaterial,
  PlaneGeometry,
  Scene,
  type MeshStandardMaterial,
  type Object3D,
  type ShaderMaterial,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { disposeObject } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';
import type { EdgeWeightScale } from './edge-resolve.ts';
import type { GlowUniforms } from './glow.ts';
import { createLightFloorMaterial } from './light-floor.ts';
import { studioLookValues, type StudioLook } from './studio-look.ts';

export interface Studio {
  scene: Scene;
  floor: Mesh<PlaneGeometry, MeshPhysicalMaterial | ShaderMaterial>;
  /** The background's tone, linear scene light (setTone). */
  background: Color;
  /** The floor's material if it reflects the studio environment (the obsidian studio's). */
  reflective: readonly MeshStandardMaterial[];
  /**
   * Sets the studio's tone in linear scene light (the backdrop, src/scene/backdrop.ts): the
   * background, the fog and the floor's own faint glow, so the unlit floor and the far floor
   * meet the backdrop in the same tone. The light studio's floor takes it as its own tone.
   */
  setTone: (tone: Color) => void;
  dispose: () => void;
}

interface FloorMaterial {
  material: MeshPhysicalMaterial | ShaderMaterial;
  reflective: readonly MeshStandardMaterial[];
  /** Sets the tone of the backdrop the floor meets, linear scene light. */
  setTone: (tone: Color) => void;
  /** Work of the floor right before it is drawn, with the floor's height: the light shadow. */
  beforeRender: ((renderer: WebGLRenderer, scene: Object3D, floorLevel: number) => void) | null;
  /** Frees what the floor holds besides its mesh (the light floor's shadow targets). */
  dispose: (() => void) | null;
}

/**
 * The obsidian studio's floor: dark and glossy, lit by the rig, with a faint glow of its own
 * in the backdrop tone, fading out in the fog. The light studio's: the backdrop's own tones
 * with the bike's soft shadow (src/scene/light-floor.ts).
 */
function createFloorMaterial(
  colors: SceneColors,
  environment: Texture,
  look: StudioLook,
  glow: GlowUniforms,
  edgeScale: EdgeWeightScale,
): FloorMaterial {
  if (look === 'light') {
    const light = createLightFloorMaterial(glow, edgeScale);
    return {
      material: light.material,
      reflective: [],
      setTone: (tone) => {
        light.base.copy(tone);
      },
      beforeRender: light.bake,
      dispose: light.dispose,
    };
  }
  const { floor: floorConfig } = LIGHTING_CONFIG;
  const material = new MeshPhysicalMaterial({
    color: colors.graphite,
    roughness: floorConfig.roughness,
    metalness: floorConfig.metalness,
    clearcoat: floorConfig.clearcoat,
    clearcoatRoughness: floorConfig.clearcoatRoughness,
    /* Set on the material (not only scene.environment) so envMapIntensity is honoured. */
    envMap: environment,
    envMapIntensity: floorConfig.envMapIntensity,
  });
  return {
    material,
    reflective: [material],
    setTone: (tone) => {
      material.emissive.copy(tone);
    },
    beforeRender: null,
    dispose: null,
  };
}

/**
 * Studio: background and fog in the backdrop tone, and the floor of the studio's look. The
 * light studio has no fog: its floor meets the backdrop by itself, and the fog would haze the
 * far parts of the exploded view in its light grey.
 */
export function createStudio(
  colors: SceneColors,
  environment: Texture,
  look: StudioLook,
  glow: GlowUniforms,
  edgeScale: EdgeWeightScale,
): Studio {
  const scene = new Scene();
  const background = new Color();
  scene.background = background;
  const fog = new Fog(new Color(), LIGHTING_CONFIG.fog.near, LIGHTING_CONFIG.fog.far);
  const values = studioLookValues(look);
  if (values.fog) {
    scene.fog = fog;
  }

  const floorMaterial = createFloorMaterial(colors, environment, look, glow, edgeScale);
  const size = values.floorSize;
  const floor = new Mesh(new PlaneGeometry(size, size), floorMaterial.material);
  floor.name = 'floor';
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const { beforeRender } = floorMaterial;
  if (beforeRender !== null) {
    floor.onBeforeRender = (renderer, rendered) => {
      beforeRender(renderer, rendered, floor.position.y);
    };
  }
  scene.add(floor);

  return {
    scene,
    floor,
    background,
    reflective: floorMaterial.reflective,
    setTone: (tone) => {
      background.copy(tone);
      fog.color.copy(tone);
      floorMaterial.setTone(tone);
    },
    dispose: () => {
      disposeObject(floor);
      floorMaterial.dispose?.();
    },
  };
}
