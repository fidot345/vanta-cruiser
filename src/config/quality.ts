export type QualityTier = 'high' | 'medium' | 'low';

export type AoQualityMode = 'Performance' | 'Low' | 'Medium' | 'High';

export interface QualityPreset {
  /** Upper DPR bound for the tier (clamped by window.devicePixelRatio). */
  maxDpr: number;
  /** Lower DPR bound before the controller drops to the next tier. */
  minDpr: number;
  /**
   * MSAA samples of the scene's own buffer, the only one with edges to smooth: the passes
   * after it write plain buffers (src/scene/postprocessing.ts), so four cost little even on
   * medium, and low takes two. None would bring the steps along every edge back.
   */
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
    multisampling: 4,
    ao: { mode: 'Low', halfRes: true },
    bloom: true,
    dof: false,
    shadowMapSize: 1024,
    topLightShadow: true,
  },
  low: {
    maxDpr: 1,
    minDpr: 0.75,
    multisampling: 2,
    ao: false,
    bloom: true,
    dof: false,
    shadowMapSize: 512,
    topLightShadow: false,
  },
};

/**
 * The step down a tier: only after the frame rate has stayed low for a while, never for a
 * short dip, one tier at a time and never back up.
 */
export interface TierDropConfig {
  /** Frame rate below this counts as low. */
  minFps: number;
  /** Low for this long without a break, ms, drops the tier by one. */
  sustainMs: number;
  /** The frame rate is counted over spans of this length, ms. */
  spanMs: number;
  /** A gap between frames longer than this (a hidden tab, a stall) restarts the count, ms. */
  maxGapMs: number;
}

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
  tierDrop: TierDropConfig;
}

/**
 * Adaptive controller: watches the frame time and trades the pixel ratio inside the tier
 * (up and down); the tier itself only steps down, after a long stretch of low frame rate.
 */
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
  /** Frame deltas above this (tab switch, GC pause) are discarded by the pixel ratio windows. */
  maxDeltaMs: 250,
  /* Below 50 FPS for 10 s in a row: one tier down. Shorter dips are let go. */
  tierDrop: {
    minFps: 50,
    sustainMs: 10_000,
    spanMs: 1000,
    maxGapMs: 1000,
  },
};

/**
 * A tier stepped down to is remembered on this device (localStorage, with the date) and the
 * next visits start there; after maxAgeDays the record is dropped and the measuring starts
 * again from the top tier.
 */
export const QUALITY_MEMORY_CONFIG = {
  key: 'vanta-cruiser:quality',
  maxAgeDays: 7,
} as const;
