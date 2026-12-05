import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { TEST_COLORS } from '../bike/test-utils.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { agxToneMap, sceneColorForDisplay, type Rgb } from './tone-mapping.ts';

const EXPOSURE = POSTFX_CONFIG.toneMapping.exposure;
const shown = (color: Color, exposure = EXPOSURE): Rgb =>
  agxToneMap([color.r, color.g, color.b], exposure);

describe('AgX on the CPU', () => {
  it('shows black as black, a grey as a grey, and white well below clipping', () => {
    expect(agxToneMap([0, 0, 0], EXPOSURE)).toEqual([0, 0, 0]);
    const grey = agxToneMap([0.18, 0.18, 0.18], 1);
    expect(Math.max(...grey) - Math.min(...grey)).toBeLessThan(1e-3);
    /* AgX keeps middle grey a little under half way on screen, and white short of 1. */
    expect(grey[1]).toBeGreaterThan(0.15);
    expect(grey[1]).toBeLessThan(0.3);
    const white = agxToneMap([1, 1, 1], 1);
    expect(white[1]).toBeLessThan(0.9);
  });

  it('rises with the scene light and with the exposure', () => {
    let previous = -1;
    for (let value = 1e-4; value < 50; value *= 1.5) {
      const next = agxToneMap([value, value, value], 1)[1];
      expect(next).toBeGreaterThanOrEqual(previous);
      previous = next;
    }
    expect(agxToneMap([0.01, 0.01, 0.01], 1.25)[1]).toBeGreaterThan(
      agxToneMap([0.01, 0.01, 0.01], 1)[1],
    );
  });
});

describe('scene colour for a tone on screen', () => {
  it('shows the obsidian tones exactly, at the rest exposure', () => {
    for (const tone of [TEST_COLORS.obsidian, TEST_COLORS.obsidianGlow]) {
      const scene = sceneColorForDisplay(tone, EXPOSURE);
      const back = shown(scene);
      expect(back[0]).toBeCloseTo(tone.r, 7);
      expect(back[1]).toBeCloseTo(tone.g, 7);
      expect(back[2]).toBeCloseTo(tone.b, 7);
    }
  });

  it('needs more scene light than the tone itself: AgX darkens the deep tones', () => {
    const tone = TEST_COLORS.obsidian;
    const scene = sceneColorForDisplay(tone, EXPOSURE);
    expect(scene.r).toBeGreaterThan(tone.r);
    expect(scene.g).toBeGreaterThan(tone.g);
    expect(scene.b).toBeGreaterThan(tone.b);
  });

  it('solves other dark colours and refuses a tone the curve cannot show', () => {
    for (const hex of [0x050505, 0x0a1420, 0x201810, 0x30404f]) {
      const tone = new Color(hex);
      const back = shown(sceneColorForDisplay(tone, EXPOSURE));
      expect(Math.abs(back[2] - tone.b)).toBeLessThan(1e-6);
    }
    expect(() => sceneColorForDisplay(new Color(1, 0, 0), EXPOSURE)).toThrow();
  });
});
