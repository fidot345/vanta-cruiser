import {
  ADAPTIVE_CONFIG,
  type AdaptiveConfig,
  QUALITY_PRESETS,
  QUALITY_TIERS,
  type QualityPreset,
  type QualityTier,
} from '../config/quality.ts';

export interface QualityState {
  tier: QualityTier;
  dpr: number;
}

const roundDpr = (value: number): number => Math.round(value * 100) / 100;

export function isQualityTier(value: string | null): value is QualityTier {
  return value !== null && (QUALITY_TIERS as readonly string[]).includes(value);
}

/** Reads a `?quality=high|medium|low` override that locks the tier (QA, screenshots). */
export function parseQualityOverride(search: string): QualityTier | null {
  const value = new URLSearchParams(search).get('quality');
  return isQualityTier(value) ? value : null;
}

export function dprBounds(preset: QualityPreset, deviceDpr: number): { min: number; max: number } {
  const max = roundDpr(Math.min(preset.maxDpr, deviceDpr));
  const min = roundDpr(Math.min(preset.minDpr, max));
  return { min, max };
}

interface Probation {
  tier: QualityTier;
  dpr: number;
  windowsLeft: number;
}

/**
 * Adaptive quality controller. Feed it frame deltas; it answers with a new state
 * when the renderer should change. It counts nothing until `watch()`: the frames under
 * the loader say nothing about the scene.
 *
 * The pixel ratio moves inside the tier: down on slow windows of frames, back up after
 * sustained fast ones. The tier (which switches heavy effects off) only steps down, one
 * tier at a time, and only once the frame rate has stayed below ADAPTIVE_CONFIG.tierDrop
 * for its whole stretch: a shorter dip changes nothing, and a machine that keeps up never
 * changes its look.
 *
 * Every DPR raise is on probation for a few windows. If frames turn slow during that
 * time, the raise is remembered as failed and that DPR is never tried again in the tier,
 * so the controller cannot oscillate between two DPR levels (each switch reallocates the
 * render targets and shows as a hitch).
 */
export class AdaptiveQuality {
  private state: QualityState;
  private deviceDpr: number;
  private readonly locked: boolean;
  private readonly config: AdaptiveConfig;
  private watching = false;
  private frameCount = 0;
  private frameSum = 0;
  private fastWindows = 0;
  private settle: number;
  /** Lowest DPR per tier that already proved too slow after a raise. */
  private failedDpr: Partial<Record<QualityTier, number>> = {};
  private probation: Probation | null = null;
  /** The span the frame rate is being counted over, and the low stretch so far, ms. */
  private spanMs = 0;
  private spanFrames = 0;
  private lowMs = 0;

  constructor(options: {
    deviceDpr: number;
    initialTier?: QualityTier;
    locked?: boolean;
    config?: AdaptiveConfig;
  }) {
    this.config = options.config ?? ADAPTIVE_CONFIG;
    this.deviceDpr = options.deviceDpr;
    this.locked = options.locked ?? false;
    const tier = options.initialTier ?? this.config.initialTier;
    this.state = { tier, dpr: dprBounds(QUALITY_PRESETS[tier], this.deviceDpr).max };
    this.settle = this.config.settleFrames;
  }

  get current(): QualityState {
    return { ...this.state };
  }

  get preset(): QualityPreset {
    return QUALITY_PRESETS[this.state.tier];
  }

  get isLocked(): boolean {
    return this.locked;
  }

  /** DPR that failed its probation in the given tier, if any. */
  failedDprFor(tier: QualityTier): number | null {
    return this.failedDpr[tier] ?? null;
  }

  /** Starts counting frames: the drive-in has started, the loader is going. */
  watch(): void {
    if (this.watching) {
      return;
    }
    this.watching = true;
    this.resetWindow();
    this.resetTierCount();
  }

  /** Forces a tier, e.g. from the dev GUI. DPR resets to the tier maximum. */
  setTier(tier: QualityTier): QualityState {
    this.state = { tier, dpr: dprBounds(QUALITY_PRESETS[tier], this.deviceDpr).max };
    this.probation = null;
    this.resetWindow();
    this.resetTierCount();
    return this.current;
  }

  /**
   * Call when the window moves to a screen with a different devicePixelRatio.
   * Another screen means another workload, so failed raises are forgotten.
   */
  setDeviceDpr(deviceDpr: number): QualityState {
    this.deviceDpr = deviceDpr;
    const { min, max } = dprBounds(this.preset, deviceDpr);
    this.state = { ...this.state, dpr: Math.min(Math.max(this.state.dpr, min), max) };
    this.failedDpr = {};
    this.probation = null;
    this.resetWindow();
    this.resetTierCount();
    return this.current;
  }

  /** Returns the new state when settings must change, otherwise null. */
  sample(deltaMs: number): QualityState | null {
    if (this.locked || !this.watching || deltaMs <= 0) {
      return null;
    }
    const lowered = this.sampleTier(deltaMs);
    if (lowered !== null || deltaMs > this.config.maxDeltaMs) {
      return lowered;
    }
    if (this.settle > 0) {
      this.settle -= 1;
      return null;
    }
    this.frameSum += deltaMs;
    this.frameCount += 1;
    if (this.frameCount < this.config.sampleWindow) {
      return null;
    }
    const average = this.frameSum / this.frameCount;
    this.frameSum = 0;
    this.frameCount = 0;

    if (average > this.config.slowFrameMs) {
      this.fastWindows = 0;
      this.failProbation();
      return this.commit(this.degraded());
    }
    this.passProbationWindow();
    if (average < this.config.fastFrameMs) {
      this.fastWindows += 1;
      if (this.fastWindows >= this.config.fastWindowsToUpgrade) {
        this.fastWindows = 0;
        const raised = this.commit(this.upgraded());
        if (raised !== null) {
          this.probation = {
            tier: raised.tier,
            dpr: raised.dpr,
            windowsLeft: this.config.upgradeProbationWindows,
          };
        }
        return raised;
      }
      return null;
    }
    this.fastWindows = 0;
    return null;
  }

  /**
   * Counts the frame rate span by span. Low spans in a row add up; a span at the rate or
   * above, or a long gap between frames (a hidden tab), starts the count again. A stretch
   * of ADAPTIVE_CONFIG.tierDrop.sustainMs drops the tier by one.
   */
  private sampleTier(deltaMs: number): QualityState | null {
    const rule = this.config.tierDrop;
    if (deltaMs > rule.maxGapMs) {
      this.resetTierCount();
      return null;
    }
    this.spanMs += deltaMs;
    this.spanFrames += 1;
    if (this.spanMs < rule.spanMs) {
      return null;
    }
    const span = this.spanMs;
    const fps = (this.spanFrames * 1000) / span;
    this.spanMs = 0;
    this.spanFrames = 0;
    if (fps >= rule.minFps) {
      this.lowMs = 0;
      return null;
    }
    this.lowMs += span;
    if (this.lowMs < rule.sustainMs) {
      return null;
    }
    this.lowMs = 0;
    const next = QUALITY_TIERS[QUALITY_TIERS.indexOf(this.state.tier) + 1];
    if (next === undefined) {
      return null;
    }
    const { min, max } = dprBounds(QUALITY_PRESETS[next], this.deviceDpr);
    this.probation = null;
    return this.commit({ tier: next, dpr: Math.min(Math.max(this.state.dpr, min), max) });
  }

  private resetTierCount(): void {
    this.spanMs = 0;
    this.spanFrames = 0;
    this.lowMs = 0;
  }

  /** A slow window right after a raise: remember that DPR as too expensive for the tier. */
  private failProbation(): void {
    const probation = this.probation;
    this.probation = null;
    if (probation?.tier !== this.state.tier || probation.dpr !== this.state.dpr) {
      return;
    }
    const previous = this.failedDpr[probation.tier];
    this.failedDpr[probation.tier] =
      previous === undefined ? probation.dpr : Math.min(previous, probation.dpr);
  }

  private passProbationWindow(): void {
    if (this.probation === null) {
      return;
    }
    this.probation.windowsLeft -= 1;
    if (this.probation.windowsLeft <= 0) {
      this.probation = null;
    }
  }

  /** One DPR step down inside the tier; at its minimum the tier stays (sampleTier steps it). */
  private degraded(): QualityState {
    const { min } = dprBounds(this.preset, this.deviceDpr);
    const lowered = roundDpr(this.state.dpr - this.config.dprStep);
    return lowered >= min ? { tier: this.state.tier, dpr: lowered } : this.state;
  }

  private upgraded(): QualityState {
    const { max } = dprBounds(this.preset, this.deviceDpr);
    const raised = Math.min(roundDpr(this.state.dpr + this.config.dprStep), max);
    const failed = this.failedDpr[this.state.tier];
    if (failed !== undefined && raised >= failed) {
      return this.state;
    }
    return { tier: this.state.tier, dpr: raised };
  }

  private commit(next: QualityState): QualityState | null {
    if (next.tier === this.state.tier && next.dpr === this.state.dpr) {
      return null;
    }
    this.state = next;
    this.resetWindow();
    return this.current;
  }

  private resetWindow(): void {
    this.frameSum = 0;
    this.frameCount = 0;
    this.fastWindows = 0;
    this.settle = this.config.settleFrames;
  }
}
