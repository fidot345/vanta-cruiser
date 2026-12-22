import type { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { TEST_COLORS } from '../bike/test-utils.ts';
import { createSceneExposure } from './exposure.ts';
import { studioLookValues, studioMixValues, type StudioMixValues } from './studio-look.ts';
import { createStudioMix } from './studio-mix.ts';
import { agxToneMap, sceneColorForDisplay } from './tone-mapping.ts';

const OBSIDIAN = studioLookValues('obsidian');
const LIGHT = studioLookValues('light');
const at = (amount: number): StudioMixValues => studioMixValues(amount, TEST_COLORS);
const STEPS = Array.from({ length: 101 }, (_, i) => i / 100);
/** Level on screen, 0…255. */
const level = (tone: Color): number => tone.clone().convertLinearToSRGB().g * 255;

describe('studioMixValues', () => {
  it.each([
    ['obsidian', 0, OBSIDIAN],
    ['light', 1, LIGHT],
  ] as const)('is exactly the %s studio at %d', (_, amount, look) => {
    const mix = at(amount);
    for (const [tone, name] of [
      [mix.base, look.tones.base],
      [mix.glow, look.tones.glow],
    ] as const) {
      const token = TEST_COLORS[name];
      expect(tone.r).toBeCloseTo(token.r, 9);
      expect(tone.g).toBeCloseTo(token.g, 9);
      expect(tone.b).toBeCloseTo(token.b, 9);
    }
    expect(mix.glowRadius).toEqual(look.glowRadius);
    expect(mix.glowDepth).toEqual({ near: look.glowDepth.near, far: look.glowDepth.far });
    expect(mix.exposure).toBe(look.exposure);
    expect(mix.bloomThreshold).toBeCloseTo(look.bloomThreshold, 9);
    expect(mix.vignette).toEqual({
      offset: look.vignette.offset,
      darkness: look.vignette.darkness,
    });
    expect(mix.room).toBe(amount);
    expect(mix.floor).toBe(amount);
  });

  it('brightens the studio in even steps on screen, never back', () => {
    for (const tone of ['base', 'glow'] as const) {
      const levels = STEPS.map((amount) => level(at(amount)[tone]));
      const steps = levels.slice(1).map((value, i) => value - (levels[i] ?? 0));
      const mean = steps.reduce((sum, step) => sum + step, 0) / steps.length;
      expect(mean).toBeGreaterThan(1.5);
      for (const step of steps) {
        expect(Math.abs(step - mean)).toBeLessThan(mean * 0.05);
      }
    }
  });

  it('has a scene colour for every tone on the way, below the bloom threshold', () => {
    for (const amount of STEPS) {
      const { base, glow, exposure, bloomThreshold } = at(amount);
      for (const tone of [base, glow]) {
        const scene = sceneColorForDisplay(tone, exposure);
        const shown = agxToneMap([scene.r, scene.g, scene.b], exposure);
        expect(shown[1]).toBeCloseTo(tone.g, 6);
        /* The studio itself never glows as it gets lighter. */
        expect(Math.max(scene.r, scene.g, scene.b)).toBeLessThan(bloomThreshold / 2);
      }
    }
  });

  it('brings the light room in evenly for the eye: equal ratios of the light of its walls', () => {
    const wall = (amount: number): number => {
      const { room } = at(amount);
      return OBSIDIAN.room.floorLevel * (1 - room) + LIGHT.room.floorLevel * room;
    };
    const ratio = (LIGHT.room.floorLevel / OBSIDIAN.room.floorLevel) ** 0.1;
    for (let i = 1; i <= 10; i += 1) {
      expect(wall(i / 10) / wall((i - 1) / 10)).toBeCloseTo(ratio, 6);
    }
  });
});

describe('createStudioMix', () => {
  it('sets every part of the scene from the one share', () => {
    const renderer = { toneMappingExposure: 0 };
    const exposure = createSceneExposure(renderer, LIGHT.exposure);
    const seen: Record<string, unknown> = {};
    const radius = { x: 0, y: 0 };
    const bloom = { luminanceMaterial: { threshold: 0 } };
    const vignette = { offset: 0, darkness: 0 };
    const set = createStudioMix({
      colors: TEST_COLORS,
      studio: {
        setDepth: (near, far) => {
          seen.depth = { near, far };
        },
        setFloor: (light) => {
          seen.floor = light;
        },
      },
      backdrop: {
        setTones: (base, glow, shownAt) => {
          seen.tones = [level(base), level(glow), shownAt];
        },
        setGlowRadius: (x, y) => {
          Object.assign(radius, { x, y });
        },
      },
      environment: () => ({
        setRoom: (share) => {
          seen.room = share;
        },
      }),
      exposure,
      bloom,
      vignette,
    });
    for (const amount of [0, 0.4, 1]) {
      const mix = at(amount);
      set(amount);
      expect(seen.tones).toEqual([level(mix.base), level(mix.glow), mix.exposure]);
      expect(seen.depth).toEqual(mix.glowDepth);
      expect(seen.floor).toBe(mix.floor);
      expect(seen.room).toBe(mix.room);
      expect(radius).toEqual(mix.glowRadius);
      expect(renderer.toneMappingExposure).toBe(mix.exposure);
      expect(bloom.luminanceMaterial.threshold).toBe(mix.bloomThreshold);
      expect(vignette).toEqual(mix.vignette);
    }
  });
});

describe('createSceneExposure', () => {
  it('is the exposure of the studio times the share the drive-in or the ride-off shows', () => {
    const renderer = { toneMappingExposure: 0 };
    const exposure = createSceneExposure(renderer, 1.25);
    expect(renderer.toneMappingExposure).toBe(1.25);
    exposure.share = 0.5;
    expect(renderer.toneMappingExposure).toBeCloseTo(0.625, 12);
    /* The studio turns while the bike rides off: neither loses what the other has set. */
    exposure.studio = 1.4;
    expect(renderer.toneMappingExposure).toBeCloseTo(0.7, 12);
    exposure.share = 1;
    expect(renderer.toneMappingExposure).toBe(1.4);
  });
});
