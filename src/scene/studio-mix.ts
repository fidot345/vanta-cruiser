import type { BloomEffect, VignetteEffect } from 'postprocessing';
import type { SceneColors } from '../core/tokens.ts';
import type { Backdrop } from './backdrop.ts';
import type { StudioEnvironment } from './environment.ts';
import type { SceneExposure } from './exposure.ts';
import type { Studio } from './stage.ts';
import { studioMixValues } from './studio-look.ts';

/** What of the scene turns with the studio. */
export interface StudioMixScene {
  colors: SceneColors;
  studio: Pick<Studio, 'setDepth' | 'setFloor'>;
  backdrop: Pick<Backdrop, 'setTones' | 'setGlowRadius'>;
  /** Read anew each time: a restored WebGL context brings another one (src/app.ts). */
  environment: () => Pick<StudioEnvironment, 'setRoom'>;
  exposure: Pick<SceneExposure, 'studio'>;
  bloom: { luminanceMaterial: Pick<BloomEffect['luminanceMaterial'], 'threshold'> };
  vignette: Pick<VignetteEffect, 'offset' | 'darkness'>;
}

/**
 * Sets the whole light studio to a share of the change from the obsidian one: the backdrop,
 * the glow, the fog, the floor, the reflections, the exposure, the bloom and the vignette, all
 * from the one share (studioMixValues), before the frame is drawn.
 */
export function createStudioMix(scene: StudioMixScene): (amount: number) => void {
  const { colors, studio, backdrop, environment, exposure, bloom, vignette } = scene;
  return (amount) => {
    const values = studioMixValues(amount, colors);
    exposure.studio = values.exposure;
    backdrop.setTones(values.base, values.glow, values.exposure);
    backdrop.setGlowRadius(values.glowRadius.x, values.glowRadius.y);
    studio.setDepth(values.glowDepth.near, values.glowDepth.far);
    studio.setFloor(values.floor);
    environment().setRoom(values.room);
    bloom.luminanceMaterial.threshold = values.bloomThreshold;
    vignette.offset = values.vignette.offset;
    vignette.darkness = values.vignette.darkness;
  };
}
