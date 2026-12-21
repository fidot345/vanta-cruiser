import type { SceneColorName } from '../core/tokens.ts';
import type { IntroTrack } from './intro.ts';

export interface LightStudioConfig {
  /**
   * On: the light studio behind the bike (session 31). Off: the obsidian studio of session 20,
   * unchanged; nothing below is read then.
   */
  enabled: boolean;
  /**
   * Colour tokens (src/core/tokens.ts) of the studio's grey edges and of the light grey middle
   * behind the bike, as they show on screen at the rest exposure where the vignette leaves the
   * frame untouched. The floor starts from the same tones at the horizon, so none shows.
   */
  tones: Readonly<{ base: SceneColorName; glow: SceneColorName }>;
  glow: Readonly<{
    /** Half-width and half-height of the light middle on screen, in frame heights. */
    radius: Readonly<{ x: number; y: number }>;
    /**
     * View depths, metres, over which the glow pass lifts the scene to the backdrop's glow
     * (the obsidian studio's fog range). The floor adds the rest of the glow itself
     * (src/scene/light-floor.ts) and the scene has no fog. It starts past the farthest part of
     * the exploded view from its camera, so no part is hazed, and ends before the floor's edge
     * as any camera of the scene sees it: the edge pixels, half floor and half backdrop, take
     * the glow like both, without a line at the horizon (src/scene/light-studio.test.ts).
     */
    depth: Readonly<{ near: number; far: number }>;
  }>;
  floor: Readonly<{
    /**
     * Side of the floor, metres; larger than the obsidian studio's (LIGHTING_CONFIG.floor),
     * so its edge stays far beyond the glow's depth range.
     */
    size: number;
    /**
     * The grey of the floor against the backdrop, so the bike reads as standing on a surface.
     * It comes in from nothing at the horizon, so none shows.
     */
    shade: Readonly<{
      /** How much of the studio's scene light the floor takes away where it is greyest, 0…1. */
      strength: number;
      /**
       * Sine of the angle below the horizon, as the camera sees the floor, at which it is
       * greyest. The floor also turns back into the backdrop over glow.depth.
       */
      slope: number;
    }>;
  }>;
  /** The soft shadow of the bike on the floor, from the lights that cast shadows (lighting.ts). */
  shadow: Readonly<{
    /** How much of the studio tone the shadow takes away where no such light reaches, 0…1. */
    strength: number;
    /**
     * Blur radius, a share of the width of each light's shadow map (the same on every tier):
     * a Gaussian with half of it as its sigma.
     */
    softness: number;
    /**
     * The shadow baked once a frame for the flat floor (src/scene/floor-shadow.ts): side of
     * its target per light in texels, and taps per side of the block of the shadow map each
     * texel compares (a 2048 map: 8 texels a side under each of 256, four taps of 2 × 2).
     */
    bake: Readonly<{ size: number; taps: number }>;
  }>;
  /**
   * The room the bike reflects (LIGHTING_CONFIG.environment): its walls fade from `floorLevel`
   * at the floor to `ceilingLevel` at the top, a share of the text white; the softboxes as they
   * are. A light floor and lower walls, as in a white studio, under a dark ceiling, so the
   * black lacquer stays black and its lower edges catch the light floor.
   */
  room: Readonly<{ floorLevel: number; ceilingLevel: number }>;
  /**
   * AgX exposure at rest (POSTFX_CONFIG.toneMapping.exposure in the obsidian studio). The
   * studio's tones are set for it, so it only brightens the bike.
   */
  exposure: number;
  /**
   * Bloom threshold in linear scene light. The studio's light middle is a pre-image through AgX
   * of about 1.3 (4–6 for a white one): the threshold stays above both, so only the lamp and the
   * brightest highlights glow.
   */
  bloom: Readonly<{ luminanceThreshold: number }>;
  /** A lighter vignette than the obsidian studio's: it only greys the corners. */
  vignette: Readonly<{ offset: number; darkness: number }>;
  /**
   * The full drive-in (the reduced-motion fade stays as it is). The light studio is some hundred
   * times brighter than the obsidian one, so at the obsidian studio's flash exposure it already
   * shows mid grey: here the headlight flashes in a studio still dark, and then the studio
   * lights come up.
   */
  driveIn: Readonly<{
    /** The exposure, in place of INTRO_CONFIG.full.tracks.exposure. */
    exposure: IntroTrack;
    /**
     * The LED peak of the flash (INTRO_CONFIG.flash) times this: the obsidian flash exposure
     * over this one, so the headlight and its bloom wash the dark frame as brightly as there.
     */
    flashLedScale: number;
  }>;
}

/**
 * Light studio (session 31, calmer in 31b): a light grey photo studio behind the bike only, the
 * rest of the site as it was. Lightest in the middle behind the bike, greyer towards the edges,
 * and a floor a little greyer still that runs into the backdrop without a horizon, with a soft
 * shadow under the bike. The numbers are the customer's to tune; the colours live in tokens.css.
 */
export const LIGHT_STUDIO_CONFIG: Readonly<LightStudioConfig> = {
  enabled: true,
  tones: { base: 'studio', glow: 'studioGlow' },
  glow: { radius: { x: 1.25, y: 0.85 }, depth: { near: 12, far: 40 } },
  floor: { size: 100, shade: { strength: 0.34, slope: 0.16 } },
  shadow: {
    strength: 0.82,
    softness: 0.04,
    bake: { size: 256, taps: 4 },
  },
  room: { floorLevel: 0.1, ceilingLevel: 0.01 },
  exposure: 1.4,
  bloom: { luminanceThreshold: 9 },
  vignette: { offset: 0.4, darkness: 0.32 },
  driveIn: {
    exposure: {
      from: 0,
      steps: [
        { to: 0.004, at: 0.7, duration: 0.12, ease: 'power2.out' },
        { to: 1, at: 1.0, duration: 2.2, ease: 'power3.in' },
      ],
    },
    flashLedScale: 12.5,
  },
};
