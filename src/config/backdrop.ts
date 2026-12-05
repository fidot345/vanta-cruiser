import type { SceneColorName } from '../core/tokens.ts';
import type { Point3 } from './camera.ts';

export interface BackdropConfig {
  /**
   * Colour tokens (src/core/tokens.ts) of the studio's main tone and of the glow behind the
   * bike, as they show on screen at the rest exposure where the vignette leaves the frame
   * untouched.
   */
  tones: Readonly<{ base: SceneColorName; glow: SceneColorName }>;
  glow: Readonly<{
    /** World point the glow sits behind, metres; it stays there as the camera moves. */
    anchor: Point3;
    /** Half-width and half-height of the glow on screen, in frame heights; the main tone beyond. */
    radius: Readonly<{ x: number; y: number }>;
  }>;
  /** Noise of half an 8-bit step on the output, against banding of the dark gradient. */
  dithering: boolean;
}

/**
 * Obsidian studio (session 20): a deep blue-black backdrop with a cold steel undertone in
 * place of black, and a soft glow behind the bike. The scene renders linear and AgX maps it
 * to the screen, so the tones are set in the scene as their pre-images through that curve
 * (src/scene/tone-mapping.ts). The background, the fog and the unlit floor take the main
 * tone: the floor round the pool reads as the studio, not as a black ring. The glow is added
 * over the empty studio and, through the fog, over the far floor (src/scene/backdrop.ts), so
 * the floor runs into the backdrop behind it without a seam at the horizon.
 */
export const BACKDROP_CONFIG = {
  tones: { base: 'obsidian', glow: 'obsidianGlow' },
  glow: {
    /* The middle of the bike at rest, at the height of the engine. */
    anchor: { x: 0.1, y: 0.7, z: 0 },
    radius: { x: 0.95, y: 0.6 },
  },
  dithering: true,
} as const satisfies BackdropConfig;
