import { describe, expect, it } from 'vitest';
import { ADAPTIVE_CONFIG, QUALITY_PRESETS } from '../config/quality.ts';
import { AdaptiveQuality, dprBounds, parseQualityOverride } from './quality.ts';

const config = { ...ADAPTIVE_CONFIG, settleFrames: 0, sampleWindow: 4, fastWindowsToUpgrade: 2 };

function feed(quality: AdaptiveQuality, deltaMs: number, frames: number) {
  let last = null;
  for (let i = 0; i < frames; i += 1) {
    last = quality.sample(deltaMs) ?? last;
  }
  return last;
}

describe('dprBounds', () => {
  it('clamps the tier range to the device pixel ratio', () => {
    expect(dprBounds(QUALITY_PRESETS.high, 2)).toEqual({ min: 1.25, max: 2 });
    expect(dprBounds(QUALITY_PRESETS.high, 1)).toEqual({ min: 1, max: 1 });
  });
});

describe('AdaptiveQuality', () => {
  it('starts at the tier maximum DPR', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 2, config });
    expect(quality.current).toEqual({ tier: 'high', dpr: 2 });
  });

  it('lowers DPR first, then drops the tier when frames are slow', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 2, config });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.5 });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.25 });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'medium', dpr: 1.25 });
  });

  it('bottoms out at the cheapest tier', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 1, initialTier: 'low', config });
    feed(quality, 40, config.sampleWindow * 10);
    expect(quality.current).toEqual({ tier: 'low', dpr: 0.75 });
  });

  it('raises DPR back after sustained fast frames but keeps the tier', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 2, config });
    feed(quality, 30, config.sampleWindow * 4);
    expect(quality.current.tier).toBe('medium');
    feed(quality, 8, config.sampleWindow * config.fastWindowsToUpgrade * 3);
    expect(quality.current).toEqual({ tier: 'medium', dpr: 1.5 });
  });

  it('ignores outlier deltas and never changes when locked', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 2, config });
    expect(feed(quality, 1000, config.sampleWindow * 3)).toBeNull();
    const locked = new AdaptiveQuality({
      deviceDpr: 2,
      initialTier: 'medium',
      locked: true,
      config,
    });
    expect(feed(locked, 40, config.sampleWindow * 3)).toBeNull();
    expect(locked.current).toEqual({ tier: 'medium', dpr: 1.5 });
  });

  it('re-clamps DPR when the device pixel ratio changes', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 2, config });
    expect(quality.setDeviceDpr(1)).toEqual({ tier: 'high', dpr: 1 });
  });
});

describe('AdaptiveQuality raise probation', () => {
  const probationConfig = { ...config, upgradeProbationWindows: 3 };
  const windowsToRaise = probationConfig.sampleWindow * probationConfig.fastWindowsToUpgrade;

  it('remembers a raise that turned slow and never retries it', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 2, config: probationConfig });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(feed(quality, 8, windowsToRaise)).toEqual({ tier: 'high', dpr: 2 });
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(quality.failedDprFor('high')).toBe(2);
    expect(feed(quality, 8, windowsToRaise * 20)).toBeNull();
    expect(quality.current).toEqual({ tier: 'high', dpr: 1.75 });
  });

  it('caps only the failed level and above', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 2, config: probationConfig });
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
    const quality = new AdaptiveQuality({ deviceDpr: 2, config: probationConfig });
    feed(quality, 30, config.sampleWindow);
    feed(quality, 8, windowsToRaise);
    feed(quality, 16.5, config.sampleWindow * probationConfig.upgradeProbationWindows);
    expect(feed(quality, 30, config.sampleWindow)).toEqual({ tier: 'high', dpr: 1.75 });
    expect(quality.failedDprFor('high')).toBeNull();
  });

  it('forgets failed raises on another screen', () => {
    const quality = new AdaptiveQuality({ deviceDpr: 2, config: probationConfig });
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
