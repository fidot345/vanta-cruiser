import { MathUtils, type Color } from 'three';
import { BACKDROP_CONFIG } from '../config/backdrop.ts';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { LIGHT_STUDIO_CONFIG } from '../config/studio.ts';
import type { SceneColorName, SceneColors } from '../core/tokens.ts';

/** The studio behind the bike: obsidian (session 20) or light (session 31). */
export type StudioLook = 'obsidian' | 'light';

/** The page's studio, from the flag in src/config/studio.ts. */
export const STUDIO_LOOK: StudioLook = LIGHT_STUDIO_CONFIG.enabled ? 'light' : 'obsidian';

/** What the two studios set differently in the scene and the post chain. */
export interface StudioLookValues {
  /** Colour tokens of the main tone and of the glow behind the bike. */
  tones: Readonly<{ base: SceneColorName; glow: SceneColorName }>;
  /** Half-width and half-height of the glow on screen, in frame heights. */
  glowRadius: Readonly<{ x: number; y: number }>;
  /**
   * View depths, metres, over which the scene's fog and the light floor turn into the backdrop.
   * In the light studio they start past every part of the bike, so its fog reaches none.
   */
  glowDepth: Readonly<{ near: number; far: number }>;
  /** Side of the floor, metres. */
  floorSize: number;
  /** Wall shades of the room the bike reflects, at the floor and at the top. */
  room: Readonly<{ floorLevel: number; ceilingLevel: number }>;
  /** AgX exposure at rest. */
  exposure: number;
  bloomThreshold: number;
  vignette: Readonly<{ offset: number; darkness: number }>;
}

/** The values of a studio: the obsidian one keeps those of its own configs, as before. */
export function studioLookValues(look: StudioLook): StudioLookValues {
  if (look === 'light') {
    return {
      tones: LIGHT_STUDIO_CONFIG.tones,
      glowRadius: LIGHT_STUDIO_CONFIG.glow.radius,
      glowDepth: LIGHT_STUDIO_CONFIG.glow.depth,
      floorSize: LIGHT_STUDIO_CONFIG.floor.size,
      room: LIGHT_STUDIO_CONFIG.room,
      exposure: LIGHT_STUDIO_CONFIG.exposure,
      bloomThreshold: LIGHT_STUDIO_CONFIG.bloom.luminanceThreshold,
      vignette: LIGHT_STUDIO_CONFIG.vignette,
    };
  }
  const { room } = LIGHTING_CONFIG.environment;
  return {
    tones: BACKDROP_CONFIG.tones,
    glowRadius: BACKDROP_CONFIG.glow.radius,
    glowDepth: LIGHTING_CONFIG.fog,
    floorSize: LIGHTING_CONFIG.floor.size,
    room: { floorLevel: room.floorLevel, ceilingLevel: room.ceilingLevel },
    exposure: POSTFX_CONFIG.toneMapping.exposure,
    bloomThreshold: POSTFX_CONFIG.bloom.luminanceThreshold,
    vignette: POSTFX_CONFIG.vignette,
  };
}

/** The studio part of the way from the obsidian one to the light one (createStudioMix). */
export interface StudioMixValues {
  /** Main tone and glow as they show on screen at `exposure`. */
  base: Color;
  glow: Color;
  glowRadius: Readonly<{ x: number; y: number }>;
  glowDepth: Readonly<{ near: number; far: number }>;
  exposure: number;
  bloomThreshold: number;
  vignette: Readonly<{ offset: number; darkness: number }>;
  /** Share of the light studio's room in what the bike reflects, 0…1. */
  room: number;
  /** Share of the light studio's floor over the obsidian one, 0…1. */
  floor: number;
}

/** Between two levels of scene light in even steps for the eye: equal ratios, not sums. */
const lerpRatio = (from: number, to: number, amount: number): number =>
  from * (to / from) ** amount;

/** Between two tones as they show on screen, in sRGB: even steps of lightness. */
function lerpTone(from: Color, to: Color, amount: number): Color {
  /* The tones themselves at the ends, without the rounding of the way to sRGB and back. */
  if (amount === 0 || amount === 1) {
    return (amount === 0 ? from : to).clone();
  }
  return from
    .clone()
    .convertLinearToSRGB()
    .lerp(to.clone().convertLinearToSRGB(), amount)
    .convertSRGBToLinear();
}

/**
 * The studio at a share of the change from the obsidian studio (0, exactly its values) to the
 * light one (1, exactly its): what turns the dark studio of the drive-in into the light one.
 * Everything follows the one share and moves in even steps on screen, so the backdrop, the
 * floor, the light and the reflections stay one studio on the way. The tones go through their
 * tones on screen, the room's walls and the bloom threshold, which are scene light, through
 * equal ratios. The light rig is the same in both studios.
 */
export function studioMixValues(amount: number, colors: SceneColors): StudioMixValues {
  const from = studioLookValues('obsidian');
  const to = studioLookValues('light');
  const between = (a: number, b: number): number => MathUtils.lerp(a, b, amount);
  /* The rooms mix as light: the share at which the walls' level is `amount` of the ratio. */
  const wall = to.room.floorLevel / from.room.floorLevel;
  return {
    base: lerpTone(colors[from.tones.base], colors[to.tones.base], amount),
    glow: lerpTone(colors[from.tones.glow], colors[to.tones.glow], amount),
    glowRadius: {
      x: between(from.glowRadius.x, to.glowRadius.x),
      y: between(from.glowRadius.y, to.glowRadius.y),
    },
    glowDepth: {
      near: between(from.glowDepth.near, to.glowDepth.near),
      far: between(from.glowDepth.far, to.glowDepth.far),
    },
    exposure: between(from.exposure, to.exposure),
    bloomThreshold: lerpRatio(from.bloomThreshold, to.bloomThreshold, amount),
    vignette: {
      offset: between(from.vignette.offset, to.vignette.offset),
      darkness: between(from.vignette.darkness, to.vignette.darkness),
    },
    room: wall === 1 ? amount : (wall ** amount - 1) / (wall - 1),
    floor: amount,
  };
}
