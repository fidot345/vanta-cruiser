import { Color, Uniform, Vector2, Vector3, type PerspectiveCamera } from 'three';
import { Effect, EffectAttribute } from 'postprocessing';
import { BACKDROP_CONFIG } from '../config/backdrop.ts';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import type { SceneColors } from '../core/tokens.ts';
import type { Studio } from './stage.ts';
import { sceneColorForDisplay } from './tone-mapping.ts';

/*
 * The glow behind the bike, added in the scene's linear light before the depth of field and
 * the tone mapping: the empty studio (far depth) takes all of it, the floor as much as the
 * fog has carried it into the backdrop (three.js linear fog by view depth, the same range),
 * so the far floor shows the same glow as the studio behind it.
 */
const fragmentShader = /* glsl */ `
uniform vec3 glowLift;
uniform vec2 glowCentre;
uniform vec2 glowRadius;
uniform float fogNear;
uniform float fogFar;

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  float fog = smoothstep(fogNear, fogFar, -getViewZ(depth));
  vec2 offset = (uv - glowCentre) * vec2(aspect, 1.0) / glowRadius;
  float glow = 1.0 - smoothstep(0.0, 1.0, length(offset));
  outputColor = vec4(inputColor.rgb + glowLift * (glow * fog), inputColor.a);
}
`;

/** Where the glow centre goes while its anchor is behind the camera: far off the frame. */
const OFF_FRAME = 1e3;

/** Soft glow behind a world point, over the empty studio and the far floor. */
export class BackdropGlowEffect extends Effect {
  /** World point the glow sits behind. */
  readonly anchor: Vector3;
  /** Glow colour minus the main tone, linear scene light. */
  readonly lift: Color;
  /** Half-width and half-height on screen, in frame heights. */
  readonly radius: Vector2;
  /** Where the anchor falls on screen, uv; far off the frame while it is behind the camera. */
  readonly centre: Vector2;
  private readonly camera: PerspectiveCamera;
  private readonly point = new Vector3();

  constructor(camera: PerspectiveCamera) {
    const lift = new Uniform(new Color());
    const centre = new Uniform(new Vector2());
    const radius = new Uniform(
      new Vector2(BACKDROP_CONFIG.glow.radius.x, BACKDROP_CONFIG.glow.radius.y),
    );
    super('BackdropGlowEffect', fragmentShader, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['glowLift', lift],
        ['glowCentre', centre],
        ['glowRadius', radius],
        ['fogNear', new Uniform(LIGHTING_CONFIG.fog.near)],
        ['fogFar', new Uniform(LIGHTING_CONFIG.fog.far)],
      ]),
    });
    const { anchor } = BACKDROP_CONFIG.glow;
    this.anchor = new Vector3(anchor.x, anchor.y, anchor.z);
    this.lift = lift.value;
    this.radius = radius.value;
    this.centre = centre.value;
    this.camera = camera;
  }

  /** Projects the anchor with the camera of the frame. */
  override update(): void {
    const point = this.point.copy(this.anchor).applyMatrix4(this.camera.matrixWorldInverse);
    if (point.z >= -this.camera.near) {
      this.centre.set(OFF_FRAME, OFF_FRAME);
      return;
    }
    point.applyMatrix4(this.camera.projectionMatrix);
    this.centre.set(point.x * 0.5 + 0.5, point.y * 0.5 + 0.5);
  }
}

/** The obsidian studio: its tones in the scene and the glow effect of the post chain. */
export interface Backdrop {
  effect: BackdropGlowEffect;
  /** Sets the main tone and the glow as they show on screen at the rest exposure. */
  setTones: (base: Color, glow: Color) => void;
}

/**
 * Sets the studio to the obsidian tones of tokens.css (BACKDROP_CONFIG): their pre-images
 * through AgX at the rest exposure go to the background, the fog and the unlit floor, the
 * glow to the effect.
 */
export function createBackdrop(
  studio: Studio,
  camera: PerspectiveCamera,
  colors: SceneColors,
  exposure: number,
): Backdrop {
  const effect = new BackdropGlowEffect(camera);
  const setTones = (base: Color, glow: Color): void => {
    const baseScene = sceneColorForDisplay(base, exposure);
    const glowScene = sceneColorForDisplay(glow, exposure);
    studio.setTone(baseScene);
    effect.lift.copy(glowScene).sub(baseScene);
  };
  const { tones } = BACKDROP_CONFIG;
  setTones(colors[tones.base], colors[tones.glow]);
  return { effect, setTones };
}
