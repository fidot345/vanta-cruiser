export type QualityTier = 'high' | 'medium' | 'low';

export type AoQualityMode = 'Performance' | 'Low' | 'Medium' | 'High';

export interface QualityPreset {
  /** Upper DPR bound for the tier (clamped by window.devicePixelRatio). */
  maxDpr: number;
  /** Lower DPR bound before the controller drops to the next tier. */
  minDpr: number;
  multisampling: number;
  ao: false | { mode: AoQualityMode; halfRes: boolean };
  bloom: boolean;
  dof: boolean;
  shadowMapSize: number;
  /**
   * Shadow of the top light. The key light always casts. The second shadow pass costs a
   * draw call per mesh (CPU bound, the same on every tier), so only the last tier for weak
   * hardware leaves it out; one shadow alone reads pale under two lights, so medium keeps
   * both.
   */
  topLightShadow: boolean;
}

/** Ordered from best to cheapest. */
export const QUALITY_TIERS: readonly QualityTier[] = ['high', 'medium', 'low'];

export const QUALITY_PRESETS: Readonly<Record<QualityTier, QualityPreset>> = {
  high: {
    maxDpr: 2,
    minDpr: 1.25,
    multisampling: 4,
    ao: { mode: 'Medium', halfRes: false },
    bloom: true,
    dof: true,
    shadowMapSize: 2048,
    topLightShadow: true,
  },
  medium: {
    maxDpr: 1.5,
    minDpr: 1,
    multisampling: 2,
    ao: { mode: 'Low', halfRes: true },
    bloom: true,
    dof: false,
    shadowMapSize: 1024,
    topLightShadow: true,
  },
  low: {
    maxDpr: 1,
    minDpr: 0.75,
    multisampling: 0,
    ao: false,
    bloom: true,
    dof: false,
    shadowMapSize: 512,
    topLightShadow: false,
  },
};

export interface AdaptiveConfig {
  initialTier: QualityTier;
  sampleWindow: number;
  slowFrameMs: number;
  fastFrameMs: number;
  fastWindowsToUpgrade: number;
  upgradeProbationWindows: number;
  settleFrames: number;
  dprStep: number;
  maxDeltaMs: number;
}

/** Adaptive controller: watches average frame time and trades DPR first, then the tier. */
export const ADAPTIVE_CONFIG: Readonly<AdaptiveConfig> = {
  initialTier: 'high',
  /** Frames per measurement window. */
  sampleWindow: 45,
  /** Window average above this (ms) counts as a slow window (~55 FPS). */
  slowFrameMs: 18.2,
  /** Window average below this (ms) counts as a fast window (~59 FPS). */
  fastFrameMs: 16.9,
  /** Consecutive fast windows needed before raising DPR again. */
  fastWindowsToUpgrade: 6,
  /**
   * Windows after a DPR raise during which a slow window marks the raise as failed.
   * A failed DPR is never tried again in that tier, so DPR cannot oscillate.
   */
  upgradeProbationWindows: 8,
  /** Frames ignored after any change, so the new settings can settle. */
  settleFrames: 30,
  dprStep: 0.25,
  /** Frame deltas above this (tab switch, GC pause) are discarded. */
  maxDeltaMs: 250,
};
