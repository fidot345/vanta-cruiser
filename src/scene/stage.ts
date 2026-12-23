import {
  Color,
  ConstantAlphaFactor,
  CustomBlending,
  Fog,
  Mesh,
  MeshPhysicalMaterial,
  OneMinusConstantAlphaFactor,
  PlaneGeometry,
  Scene,
  type MeshStandardMaterial,
  type ShaderMaterial,
  type Texture,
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
  /** The floor of the studio's look. */
  floor: Mesh<PlaneGeometry, MeshPhysicalMaterial | ShaderMaterial>;
  /**
   * The obsidian floor of the drive-in, over the light one until the studio has turned light
   * (setFloor); null in the obsidian studio, whose only floor it is.
   */
  darkFloor: Mesh<PlaneGeometry, MeshPhysicalMaterial> | null;
  fog: Fog;
  /** The background's tone, linear scene light (setTone). */
  background: Color;
  /** The floor's material that reflects the studio environment (the obsidian floor's). */
  reflective: readonly MeshStandardMaterial[];
  /**
   * Sets the studio's tone in linear scene light (the backdrop, src/scene/backdrop.ts): the
   * background, the fog and the obsidian floor's own faint glow, so the unlit floor and the
   * far floor meet the backdrop in the same tone. The light floor takes it as its own tone.
   */
  setTone: (tone: Color) => void;
  /** Sets the view depths over which the fog and the light floor turn into the backdrop. */
  setDepth: (near: number, far: number) => void;
  /** Which floor shows in the light studio: 0 the obsidian one … 1 its own, between both. */
  setFloor: (light: number) => void;
  dispose: () => void;
}

/** The obsidian studio's floor: dark and glossy, lit by the rig, glowing faintly in its tone. */
function createDarkFloorMaterial(colors: SceneColors, environment: Texture): MeshPhysicalMaterial {
  const { floor } = LIGHTING_CONFIG;
  return new MeshPhysicalMaterial({
    color: colors.graphite,
    roughness: floor.roughness,
    metalness: floor.metalness,
    clearcoat: floor.clearcoat,
    clearcoatRoughness: floor.clearcoatRoughness,
    /* Set on the material (not only scene.environment) so envMapIntensity is honoured. */
    envMap: environment,
    envMapIntensity: floor.envMapIntensity,
  });
}

function createFloor<M extends MeshPhysicalMaterial | ShaderMaterial>(
  name: string,
  size: number,
  material: M,
): Mesh<PlaneGeometry, M> {
  const floor = new Mesh(new PlaneGeometry(size, size), material);
  floor.name = name;
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  return floor;
}

/** Drawn after the light floor under it and the bike, before the backdrop. */
const DARK_FLOOR_ORDER = 0.5;

/**
 * Studio: background and fog in the backdrop tone, and the floor of the studio's look. The
 * obsidian floor fades out in the fog; the light one is the backdrop's own tones with the
 * bike's soft shadow (src/scene/light-floor.ts).
 *
 * The light studio has both: the bike drives in on the obsidian floor. That one lies on the
 * light floor and is blended over it by the blend constant, as a whole: its alpha carries the
 * weight of its samples (src/scene/edge-resolve.ts). At either end only one of them is drawn.
 * The fog of the light studio starts past every part of the bike and hazes none; of the bike
 * only the lamp takes it, in the drive-in (src/app.ts).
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
  const { floorSize, glowDepth } = studioLookValues(look);
  const fog = new Fog(new Color(), glowDepth.near, glowDepth.far);
  scene.fog = fog;
  const dark = createDarkFloorMaterial(colors, environment);

  const setBackground = (tone: Color): void => {
    background.copy(tone);
    fog.color.copy(tone);
    dark.emissive.copy(tone);
  };
  const setDepth = (near: number, far: number): void => {
    fog.near = near;
    fog.far = far;
    glow.near.value = near;
    glow.far.value = far;
  };

  if (look !== 'light') {
    const floor = createFloor('floor', floorSize, dark);
    scene.add(floor);
    return {
      scene,
      floor,
      darkFloor: null,
      fog,
      background,
      reflective: [dark],
      setTone: setBackground,
      setDepth,
      setFloor: () => undefined,
      dispose: () => {
        disposeObject(floor);
      },
    };
  }

  const light = createLightFloorMaterial(glow, edgeScale);
  const floor = createFloor('floor', floorSize, light.material);
  /* The bike's shadow for this frame, right before the floor is drawn. */
  floor.onBeforeRender = (renderer, rendered) => {
    light.bake(renderer, rendered, floor.position.y);
  };
  dark.blending = CustomBlending;
  dark.blendSrc = ConstantAlphaFactor;
  dark.blendDst = OneMinusConstantAlphaFactor;
  /* A hair nearer than the light floor in the same plane, so the two never fight for depth. */
  dark.polygonOffset = true;
  dark.polygonOffsetFactor = -1;
  dark.polygonOffsetUnits = -1;
  const darkFloor = createFloor('dark-floor', floorSize, dark);
  darkFloor.renderOrder = DARK_FLOOR_ORDER;
  scene.add(floor, darkFloor);
  const setFloor = (share: number): void => {
    dark.blendAlpha = 1 - share;
    darkFloor.visible = share < 1;
    floor.visible = share > 0;
  };
  setFloor(1);

  return {
    scene,
    floor,
    darkFloor,
    fog,
    background,
    reflective: [dark],
    setTone: (tone) => {
      setBackground(tone);
      light.base.copy(tone);
    },
    setDepth,
    setFloor,
    dispose: () => {
      disposeObject(floor);
      disposeObject(darkFloor);
      light.dispose();
    },
  };
}
