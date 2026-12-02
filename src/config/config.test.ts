import tokensCss from '../styles/tokens.css?raw';
import { describe, expect, it } from 'vitest';
import { GROUP_IDS, MAX_OBJECTS, OBJECT_IDS } from '../bike/object-ids.ts';
import { parseTokenColor, SCENE_COLOR_TOKENS } from '../core/tokens.ts';
import { COPY } from '../data/copy.ts';
import { OBJECT_SPECS } from '../data/specs.ts';
import { ADAPTIVE_CONFIG, QUALITY_PRESETS, QUALITY_TIERS } from './quality.ts';
import { DEVICE_CONFIG } from './device.ts';

describe('quality presets', () => {
  it('get cheaper from tier to tier', () => {
    for (let i = 1; i < QUALITY_TIERS.length; i += 1) {
      const better = QUALITY_PRESETS[QUALITY_TIERS[i - 1] ?? 'high'];
      const cheaper = QUALITY_PRESETS[QUALITY_TIERS[i] ?? 'low'];
      expect(cheaper.maxDpr).toBeLessThanOrEqual(better.maxDpr);
      expect(cheaper.multisampling).toBeLessThanOrEqual(better.multisampling);
      expect(cheaper.shadowMapSize).toBeLessThanOrEqual(better.shadowMapSize);
      expect(Number(cheaper.topLightShadow)).toBeLessThanOrEqual(Number(better.topLightShadow));
    }
  });

  it('have a valid DPR range and a sane adaptive window', () => {
    for (const tier of QUALITY_TIERS) {
      const preset = QUALITY_PRESETS[tier];
      expect(preset.minDpr).toBeGreaterThan(0);
      expect(preset.minDpr).toBeLessThanOrEqual(preset.maxDpr);
    }
    expect(ADAPTIVE_CONFIG.fastFrameMs).toBeLessThan(ADAPTIVE_CONFIG.slowFrameMs);
  });
});

describe('design tokens', () => {
  it('define every colour the scene reads, with the brief palette', () => {
    const value = (token: string): string => {
      const match = new RegExp(`${token}:\\s*([^;]+);`).exec(tokensCss);
      return match?.[1]?.trim() ?? '';
    };
    for (const token of Object.values(SCENE_COLOR_TOKENS)) {
      expect(() => parseTokenColor(token, value(token))).not.toThrow();
    }
    expect(value('--color-black')).toBe('#050505');
    expect(value('--color-copper')).toBe('#b87333');
    expect(value('--color-copper-light')).toBe('#e0a070');
  });

  it('serve the font from our own domain', () => {
    expect(tokensCss).toContain("url('/fonts/InterVariable.woff2')");
    expect(tokensCss).not.toMatch(/https?:\/\//);
  });
});

describe('content', () => {
  it('labels up to 35 objects; the nine groups of the brief stay as nodes', () => {
    expect(OBJECT_IDS.length).toBeLessThanOrEqual(MAX_OBJECTS);
    expect(Object.keys(OBJECT_SPECS).sort()).toEqual([...OBJECT_IDS].sort());
    expect(GROUP_IDS).toEqual([
      'engine',
      'wheels',
      'fork',
      'tank',
      'exhaust',
      'handlebars',
      'headlight',
      'seat',
      'brakes',
      'frame',
    ]);
  });

  it('uses the agreed mobile copy and breakpoint', () => {
    expect(COPY.gate.text).toBe(
      'This experience is built for desktop. Please open it on a laptop or PC.',
    );
    expect(DEVICE_CONFIG.minViewportWidth).toBe(1024);
  });
});
