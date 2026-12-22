import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DISASSEMBLY_CONFIG } from '../config/disassembly.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { discTaps, FocusBlurEffect } from './focus-blur.ts';

describe('depth of field', () => {
  const { bokehScale, discRadius, focusRange, taps } = POSTFX_CONFIG.dof;

  it('spreads its taps evenly over the disc', () => {
    const disc = discTaps(taps);
    expect(disc).toHaveLength(taps);
    const within = (radius: number): number =>
      disc.filter(([, , distance]) => distance <= radius).length / taps;
    for (const [x, y, distance] of disc) {
      expect(Math.hypot(x, y)).toBeCloseTo(distance, 9);
      expect(distance).toBeLessThanOrEqual(1);
    }
    expect(within(0.5)).toBeCloseTo(0.25, 1);
    expect(within(Math.SQRT1_2)).toBeCloseTo(0.5, 1);
  });

  it('leaves no gaps between the taps at the widest blur of the scene', () => {
    const { shots, focus } = DISASSEMBLY_CONFIG.full;
    const scales = [bokehScale, shots.focus.bokehScale, focus.engine.bokehScale];
    const radius = Math.max(...scales) * discRadius;
    expect(radius).toBeGreaterThan(discRadius);
    /* Each tap reads the 3 × 3 pixels the first step has spread. */
    expect(Math.sqrt((Math.PI * radius ** 2) / taps)).toBeLessThan(2);
  });

  it('starts from the focus at rest and takes the scroll scene’s', () => {
    const target = new Vector3(1, 2, 3);
    const effect = new FocusBlurEffect(new PerspectiveCamera(), target);
    expect(effect.target).toBe(target);
    expect(effect.focusRange).toBe(focusRange);
    expect(effect.bokehScale).toBeCloseTo(bokehScale, 9);
    effect.focusRange = 0.55;
    effect.bokehScale = 3.6;
    expect(effect.focusRange).toBe(0.55);
    expect(effect.bokehScale).toBeCloseTo(3.6, 9);
    effect.dispose();
  });
});
