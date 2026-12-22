import { BACKDROP_CONFIG } from '../config/backdrop.ts';
import type { FlashProfile, IntroPlan } from '../config/intro.ts';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { LIGHT_STUDIO_CONFIG } from '../config/studio.ts';
import type { SceneColorName } from '../core/tokens.ts';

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
  /** View depths, metres, over which the glow pass lifts the scene to the glow. */
  glowDepth: Readonly<{ near: number; far: number }>;
  /** Linear fog of the scene, in the main tone; none in the light studio. */
  fog: boolean;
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
      fog: false,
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
    fog: true,
    floorSize: LIGHTING_CONFIG.floor.size,
    room: { floorLevel: room.floorLevel, ceilingLevel: room.ceilingLevel },
    exposure: POSTFX_CONFIG.toneMapping.exposure,
    bloomThreshold: POSTFX_CONFIG.bloom.luminanceThreshold,
    vignette: POSTFX_CONFIG.vignette,
  };
}

/**
 * The full drive-in as the studio plays it: the light studio flashes the headlight in the dark
 * at its own exposure (LIGHT_STUDIO_CONFIG.driveIn); the obsidian one as it was.
 */
export function driveInForLook(plan: IntroPlan, look: StudioLook): IntroPlan {
  if (look !== 'light') {
    return plan;
  }
  return { ...plan, tracks: { ...plan.tracks, exposure: LIGHT_STUDIO_CONFIG.driveIn.exposure } };
}

/** The drive-in's headlight flash as the studio plays it, brighter at the light one's exposure. */
export function driveInFlashForLook(flash: FlashProfile, look: StudioLook): FlashProfile {
  if (look !== 'light') {
    return flash;
  }
  return { ...flash, ledPeak: flash.ledPeak * LIGHT_STUDIO_CONFIG.driveIn.flashLedScale };
}
