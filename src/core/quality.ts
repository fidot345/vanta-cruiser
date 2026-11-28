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

/**
 * Adaptive quality controller. Feed it frame deltas; it answers with a new state
 * when the renderer should change. Order of degradation: lower DPR inside the tier,
 * then drop to the next tier (which switches off heavy effects). Recovery only raises
 * DPR inside the current tier, so the tier never ping-pongs.
 */
export class AdaptiveQuality {
  private state: QualityState;
  private deviceDpr: number;
  private readonly locked: boolean;
  private readonly config: AdaptiveConfig;
  private frameCount = 0;
  private frameSum = 0;
  private fastWindows = 0;
  private settle: number;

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

  /** Forces a tier, e.g. from the dev GUI. DPR resets to the tier maximum. */
  setTier(tier: QualityTier): QualityState {
    this.state = { tier, dpr: dprBounds(QUALITY_PRESETS[tier], this.deviceDpr).max };
    this.resetWindow();
    return this.current;
  }

  /** Call when the window moves to a screen with a different devicePixelRatio. */
  setDeviceDpr(deviceDpr: number): QualityState {
    this.deviceDpr = deviceDpr;
    const { min, max } = dprBounds(this.preset, deviceDpr);
    this.state = { ...this.state, dpr: Math.min(Math.max(this.state.dpr, min), max) };
    this.resetWindow();
    return this.current;
  }

  /** Returns the new state when settings must change, otherwise null. */
  sample(deltaMs: number): QualityState | null {
    if (this.locked || deltaMs <= 0 || deltaMs > this.config.maxDeltaMs) {
      return null;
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
      return this.commit(this.degraded());
    }
    if (average < this.config.fastFrameMs) {
      this.fastWindows += 1;
      if (this.fastWindows >= this.config.fastWindowsToUpgrade) {
        this.fastWindows = 0;
        return this.commit(this.upgraded());
      }
      return null;
    }
    this.fastWindows = 0;
    return null;
  }

  private degraded(): QualityState {
    const { min } = dprBounds(this.preset, this.deviceDpr);
    const lowered = roundDpr(this.state.dpr - this.config.dprStep);
    if (lowered >= min) {
      return { tier: this.state.tier, dpr: lowered };
    }
    const nextTier = QUALITY_TIERS[QUALITY_TIERS.indexOf(this.state.tier) + 1];
    if (nextTier === undefined) {
      return this.state;
    }
    const { max } = dprBounds(QUALITY_PRESETS[nextTier], this.deviceDpr);
    return { tier: nextTier, dpr: Math.min(this.state.dpr, max) };
  }

  private upgraded(): QualityState {
    const { max } = dprBounds(this.preset, this.deviceDpr);
    return {
      tier: this.state.tier,
      dpr: Math.min(roundDpr(this.state.dpr + this.config.dprStep), max),
    };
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
