import { describe, expect, it } from 'vitest';
import { ADAPTIVE_CONFIG, QUALITY_PRESETS } from '../config/quality.ts';
import { AdaptiveQuality, dprBounds, parseQualityOverride } from './quality.ts';

const config = { ...ADAPTIVE_CONFIG, settleFrames: 0, sampleWindow: 4, fastWindowsToUpgrade: 2 };

/** A controller that counts frames from the start, as after the loader. */
function watched(options: ConstructorParameters<typeof AdaptiveQuality>[0]): AdaptiveQuality {
  const quality = new AdaptiveQuality(options);
  quality.watch();
  return quality;
}

function feed(quality: AdaptiveQuality, deltaMs: number, count: number) {
  let last = null;
  for (let i = 0; i < count; i += 1) {
    last = quality.sample(deltaMs) ?? last;
  }
  return last;
}

/** Frames of `deltaMs` that take `ms`. */
const frames = (ms: number, deltaMs: number): number => Math.ceil(ms / deltaMs);

const RULE = ADAPTIVE_CONFIG.tierDrop;
const SUSTAIN = RULE.sustainMs;
/** A frame time below the rule's frame rate (about 33 FPS) and one above it (about 62 FPS). */
const LOW_FRAME = 30;
const OK_FRAME = 16;

describe('dprBounds', () => {
  it('clamps the tier range to the device pixel ratio', () => {
    expect(dprBounds(QUALITY_PRESETS.high, 2)).toEqual({ min: 1.25, max: 2 });
    expect(dprBounds(QUALITY_PRESETS.high, 1)).toEqual({ min: 1, max: 1 });
  });
});

describe('AdaptiveQuality', () => {
  it('starts at the tier maximum DPR', () => {
    const quality = watched({ deviceDpr: 2, config });
    expect(quality.current).toEqual({ tier: 'high', dpr: 2 });
  });

  it('lowers DPR inside the tier on slow windows, down to its minimum', () => {
    const quality = watched({ deviceDpr: 2, config });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.5 });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.25 });
    expect(feed(quality, 30, config.sampleWindow)).toBeNull();
    expect(quality.current).toEqual({ tier: 'high', dpr: 1.25 });
  });

  it('bottoms out at the cheapest tier', () => {
    const quality = watched({ deviceDpr: 1, initialTier: 'low', config });
    feed(quality, 40, frames(30_000, 40));
    expect(quality.current).toEqual({ tier: 'low', dpr: 0.75 });
  });

  it('raises DPR back after sustained fast frames but keeps the tier', () => {
    const quality = watched({ deviceDpr: 2, config });
    feed(quality, 30, frames(SUSTAIN + 1000, 30));
    expect(quality.current.tier).toBe('medium');
    feed(quality, 8, config.sampleWindow * config.fastWindowsToUpgrade * 3);
    expect(quality.current).toEqual({ tier: 'medium', dpr: 1.5 });
  });

  it('ignores long gaps between frames and never changes when locked', () => {
    const quality = watched({ deviceDpr: 2, config });
    expect(feed(quality, RULE.maxGapMs * 2, frames(SUSTAIN * 3, RULE.maxGapMs * 2))).toBeNull();
    const locked = watched({
      deviceDpr: 2,
      initialTier: 'medium',
      locked: true,
      config,
    });
    expect(feed(locked, 40, config.sampleWindow * 3)).toBeNull();
    expect(locked.current).toEqual({ tier: 'medium', dpr: 1.5 });
  });

  it('re-clamps DPR when the device pixel ratio changes', () => {
    const quality = watched({ deviceDpr: 2, config });
    expect(quality.setDeviceDpr(1)).toEqual({ tier: 'high', dpr: 1 });
  });
});

describe('AdaptiveQuality tier steps', () => {
  /** Feeds frames until the tier changes; returns the time it took, ms, or null. */
  function timeToTierChange(quality: AdaptiveQuality, deltaMs: number, limitMs: number) {
    const start = quality.current.tier;
    for (let elapsed = deltaMs; elapsed <= limitMs; elapsed += deltaMs) {
      quality.sample(deltaMs);
      if (quality.current.tier !== start) {
        return elapsed;
      }
    }
    return null;
  }

  it('steps down one tier after the frame rate stays low for the whole stretch', () => {
    const quality = watched({ deviceDpr: 1, config });
    const first = timeToTierChange(quality, LOW_FRAME, SUSTAIN * 2);
    expect(quality.current.tier).toBe('medium');
    expect(first).toBeGreaterThanOrEqual(SUSTAIN);
    expect(first).toBeLessThan(SUSTAIN + RULE.spanMs + LOW_FRAME);
    /* The next tier has its own stretch to fail. */
    const second = timeToTierChange(quality, LOW_FRAME, SUSTAIN * 2);
    expect(quality.current.tier).toBe('low');
    expect(second).toBeGreaterThanOrEqual(SUSTAIN);
    expect(timeToTierChange(quality, LOW_FRAME, SUSTAIN * 3)).toBeNull();
    expect(quality.current.tier).toBe('low');
  });

  it('keeps the tier through shorter dips', () => {
    const quality = watched({ deviceDpr: 1, config });
    for (let round = 0; round < 5; round += 1) {
      feed(quality, LOW_FRAME, frames(SUSTAIN - 2 * RULE.spanMs, LOW_FRAME));
      feed(quality, OK_FRAME, frames(RULE.spanMs * 2, OK_FRAME));
    }
    expect(quality.current.tier).toBe('high');
  });

  it('starts the count again after a long gap (a hidden tab)', () => {
    const quality = watched({ deviceDpr: 1, config });
    feed(quality, LOW_FRAME, frames(SUSTAIN * 0.6, LOW_FRAME));
    quality.sample(RULE.maxGapMs + 1);
    feed(quality, LOW_FRAME, frames(SUSTAIN * 0.6, LOW_FRAME));
    expect(quality.current.tier).toBe('high');
  });

  it('counts very slow frames too', () => {
    const quality = watched({ deviceDpr: 1, config });
    const slow = ADAPTIVE_CONFIG.maxDeltaMs + 50;
    expect(timeToTierChange(quality, slow, SUSTAIN * 2)).not.toBeNull();
    expect(quality.current.tier).toBe('medium');
  });

  it('never steps back up, whatever the frame rate', () => {
    const quality = watched({ deviceDpr: 1, config });
    timeToTierChange(quality, LOW_FRAME, SUSTAIN * 2);
    expect(quality.current.tier).toBe('medium');
    feed(quality, 4, frames(SUSTAIN * 20, 4));
    expect(quality.current.tier).toBe('medium');
  });

  it('keeps the dropped DPR inside the next tier', () => {
    const quality = watched({ deviceDpr: 2, config });
    timeToTierChange(quality, LOW_FRAME, SUSTAIN * 2);
    expect(quality.current).toEqual({ tier: 'medium', dpr: 1.25 });
  });

  it('counts nothing before watch(): the loader is up', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 2, config });
    expect(feed(quality, LOW_FRAME, frames(SUSTAIN * 3, LOW_FRAME))).toBeNull();
    expect(quality.current).toEqual({ tier: 'high', dpr: 2 });
    quality.watch();
    expect(feed(quality, LOW_FRAME, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
  });
});

describe('AdaptiveQuality raise probation', () => {
  const probationConfig = { ...config, upgradeProbationWindows: 3 };
  const windowsToRaise = probationConfig.sampleWindow * probationConfig.fastWindowsToUpgrade;

  it('remembers a raise that turned slow and never retries it', () => {
    const quality = watched({ deviceDpr: 2, config: probationConfig });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(feed(quality, 8, windowsToRaise)).toEqual({ tier: 'high', dpr: 2 });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(quality.failedDprFor('high')).toBe(2);
    expect(feed(quality, 8, windowsToRaise * 20)).toBeNull();
    expect(quality.current).toEqual({ tier: 'high', dpr: 1.75 });
  });

  it('caps only the failed level and above', () => {
    const quality = watched({ deviceDpr: 2, config: probationConfig });
    feed(quality, 30, config.sampleWindow * 2);
    expect(quality.current.dpr).toBe(1.5);
    expect(feed(quality, 8, windowsToRaise)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(feed(quality, 8, windowsToRaise)).toEqual({ tier: 'high', dpr: 2 });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(quality.failedDprFor('high')).toBe(2);
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.5 });
    expect(feed(quality, 8, windowsToRaise)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(feed(quality, 8, windowsToRaise * 20)).toBeNull();
    expect(quality.current).toEqual({ tier: 'high', dpr: 1.75 });
  });

  it('keeps a raise that stayed fast through probation', () => {
    const quality = watched({ deviceDpr: 2, config: probationConfig });
    feed(quality, 30, config.sampleWindow);
    feed(quality, 8, windowsToRaise);
    feed(quality, 16.5, config.sampleWindow * probationConfig.upgradeProbationWindows);
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(quality.failedDprFor('high')).toBeNull();
  });

  it('forgets failed raises on another screen', () => {
    const quality = watched({ deviceDpr: 2, config: probationConfig });
    feed(quality, 30, config.sampleWindow);
    feed(quality, 8, windowsToRaise);
    feed(quality, 30, config.sampleWindow);
    expect(quality.failedDprFor('high')).toBe(2);
    quality.setDeviceDpr(2);
    expect(quality.failedDprFor('high')).toBeNull();
  });
});

describe('parseQualityOverride', () => {
  it('accepts known tiers only', () => {
    expect(parseQualityOverride('?quality=low')).toBe('low');
    expect(parseQualityOverride('?quality=ultra')).toBeNull();
    expect(parseQualityOverride('')).toBeNull();
  });
});
