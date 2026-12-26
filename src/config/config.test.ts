import tokensCss from '../styles/tokens.css?raw';
import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { GROUP_IDS, MAX_OBJECTS, OBJECT_IDS } from '../bike/object-ids.ts';
import { TEST_COLORS } from '../bike/test-utils.ts';
import { parseTokenColor, SCENE_COLOR_TOKENS } from '../core/tokens.ts';
import { COPY } from '../data/copy.ts';
import { OBJECT_SPECS } from '../data/specs.ts';
import { agxToneMap, sceneColorForDisplay } from '../scene/tone-mapping.ts';
import { ADAPTIVE_CONFIG, QUALITY_PRESETS, QUALITY_TIERS } from './quality.ts';
import { DEVICE_CONFIG } from './device.ts';
import { LIGHT_STUDIO_CONFIG } from './studio.ts';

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

  it('smooth the edges of the parts on every tier, however low the quality drops', () => {
    for (const tier of QUALITY_TIERS) {
      expect(QUALITY_PRESETS[tier].multisampling, tier).toBeGreaterThanOrEqual(2);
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

  it('give the studio a deep, cold obsidian tone near the brief, the glow a step lighter', () => {
    const channels = (token: string): number[] => {
      const match = new RegExp(`${token}:\\s*#([0-9a-f]{6});`).exec(tokensCss);
      const hex = match?.[1] ?? '';
      return [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    };
    const near = (actual: number[], brief: readonly number[]): void => {
      actual.forEach((value, index) => {
        expect(Math.abs(value - (brief[index] ?? 0))).toBeLessThanOrEqual(2);
      });
    };
    const base = channels('--color-obsidian');
    const glow = channels('--color-obsidian-glow');
    /* The brief: about #070b10, a soft gradient to about #101a24 behind the bike. */
    near(base, [0x07, 0x0b, 0x10]);
    near(glow, [0x10, 0x1a, 0x24]);
    for (const [r = 0, g = 0, b = 0] of [base, glow]) {
      expect(b).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(r);
    }
    expect(glow.every((value, index) => value > (base[index] ?? 0))).toBe(true);
    expect(`#${TEST_COLORS.obsidian.getHexString()}`).toBe(
      `#${base.map((v) => v.toString(16).padStart(2, '0')).join('')}`,
    );
    expect(`#${TEST_COLORS.obsidianGlow.getHexString()}`).toBe(
      `#${glow.map((v) => v.toString(16).padStart(2, '0')).join('')}`,
    );
  });

  it('keep the parts list readable: 4.5 : 1 on the studio (WCAG AA), done brighter than idle', () => {
    const hex = (token: string): number[] => {
      const digits = new RegExp(`${token}:\\s*#([0-9a-f]{6});`).exec(tokensCss)?.[1] ?? '';
      return [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16));
    };
    /* `rgb(r g b / alpha)` tokens: the text colour and its alpha. */
    const translucent = (token: string): { rgb: number[]; alpha: number } => {
      const match = new RegExp(`${token}:\\s*rgb\\((\\d+) (\\d+) (\\d+) / ([\\d.]+)\\);`).exec(
        tokensCss,
      );
      return {
        rgb: [match?.[1], match?.[2], match?.[3]].map(Number),
        alpha: Number(match?.[4]),
      };
    };
    const linear = (value: number): number => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = ([r = 0, g = 0, b = 0]: number[]): number =>
      0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    const contrast = (token: string, background: number[]): number => {
      const { rgb, alpha } = translucent(token);
      const shown = rgb.map(
        (value, index) => value * alpha + (background[index] ?? 0) * (1 - alpha),
      );
      const [high, low] = [luminance(shown), luminance(background)].sort((a, b) => b - a);
      return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
    };
    for (const studio of ['--color-obsidian', '--color-obsidian-glow']) {
      expect(contrast('--color-text-dim', hex(studio)), studio).toBeGreaterThanOrEqual(4.5);
    }
    expect(translucent('--color-text-done').alpha).toBeGreaterThan(
      translucent('--color-text-dim').alpha,
    );
  });

  it('keep the text over the light studio black, at 4.5 : 1 on its edges, floor and outline (WCAG AA)', () => {
    const block = tokensCss.slice(tokensCss.indexOf("\n:root[data-studio='light']"));
    expect(block.length).toBeLessThan(tokensCss.length);
    const hex = (token: string): number[] => {
      const digits = new RegExp(`${token}:\\s*#([0-9a-f]{6});`).exec(tokensCss)?.[1] ?? '';
      return [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16));
    };
    const linear = (value: number): number => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const luminance = ([r = 0, g = 0, b = 0]: readonly number[]): number =>
      0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    const contrast = (text: readonly number[], background: readonly number[]): number => {
      const [high, low] = [luminance(text), luminance(background)].sort((a, b) => b - a);
      return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
    };
    const ink = hex('--color-ink');
    /* The grey edge of the studio as the vignette darkens it beside the parts list. */
    const studio = hex('--color-studio');
    const edge = studio.map((value) => value * 0.95);
    /* The floor where it is greyest, at the grey edge of the studio. */
    const { exposure, floor } = LIGHT_STUDIO_CONFIG;
    const base = sceneColorForDisplay(TEST_COLORS.studio, exposure);
    base.multiplyScalar(1 - floor.shade.strength);
    const greyest = new Color(...agxToneMap([base.r, base.g, base.b], exposure));
    greyest.convertLinearToSRGB();
    const ground = [greyest.r, greyest.g, greyest.b].map((value) => value * 255);
    /* The outline of the letters: the studio's tone with a share of ink. */
    const share =
      Number(
        /--color-halo-light:\s*color-mix\(in srgb, var\(--color-studio\) (\d+)%/.exec(
          tokensCss,
        )?.[1],
      ) / 100;
    const halo = studio.map((value, index) => value * share + (ink[index] ?? 0) * (1 - share));
    expect(block).toMatch(/--color-text:\s*var\(--color-ink\);/);
    /* Every text is black, the counters and the active part too; copper is left to the lines. */
    expect(Math.max(...ink)).toBeLessThan(8);
    expect(block).toMatch(/--color-copper-light:\s*var\(--color-ink\);/);
    /* No shade behind the text: the outline of its letters stands in for it. */
    expect(block).toMatch(/--color-scrim:\s*transparent;/);
    expect(block).toMatch(/--color-halo:\s*var\(--color-halo-light\);/);
    for (const background of [edge, ground, halo]) {
      expect(contrast(ink, background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(hex('--color-copper-deep'), background)).toBeGreaterThanOrEqual(4.5);
    }
    /* The final button under the pointer: the light text of :root on deep copper. */
    expect(tokensCss).toMatch(/--color-on-copper:\s*var\(--color-text\);/);
    expect(contrast(hex('--color-text'), hex('--color-copper-deep'))).toBeGreaterThanOrEqual(4.5);
    for (const name of ['muted', 'dim', 'done']) {
      const token = `--color-ink-${name}`;
      expect(block).toContain(`--color-text-${name}: var(${token});`);
      const match = new RegExp(`${token}:\\s*rgb\\((\\d+) (\\d+) (\\d+) / ([\\d.]+)\\);`).exec(
        tokensCss,
      );
      const rgb = [match?.[1], match?.[2], match?.[3]].map(Number);
      const alpha = Number(match?.[4]);
      expect(rgb, token).toEqual(ink);
      for (const background of [edge, ground, halo]) {
        const shown = rgb.map(
          (value, index) => value * alpha + (background[index] ?? 0) * (1 - alpha),
        );
        expect(contrast(shown, background), token).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('serve the font from our own domain', () => {
    expect(tokensCss).toContain("url('/fonts/ArchivoVariable-latin.woff2')");
    expect(tokensCss).not.toMatch(/https?:\/\//);
  });

  it('set every character of the copy in the Latin cut of the font', () => {
    const ranges = (/unicode-range:([^;]+);/.exec(tokensCss)?.[1] ?? '')
      .split(',')
      .map((range) => range.trim().replace(/^U\+/, '').split('-'))
      .map(([from = '', to]) => [Number.parseInt(from, 16), Number.parseInt(to ?? from, 16)]);
    expect(ranges.length).toBeGreaterThan(0);
    const strings: string[] = [];
    const collect = (value: unknown): void => {
      if (typeof value === 'string') {
        strings.push(value);
      } else if (typeof value === 'object' && value !== null) {
        Object.values(value).forEach(collect);
      }
    };
    collect(COPY);
    collect(OBJECT_SPECS);
    /* The callouts' meta line and the loader's counter (labels.ts, loader.ts). */
    strings.push(' · ', '%');
    const outside = [...new Set(strings.join(''))].filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return !ranges.some(([from = 0, to = 0]) => code >= from && code <= to);
    });
    expect(outside).toEqual([]);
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

  it('uses the agreed notice copy and breakpoint', () => {
    expect(COPY.gate.text).toBe(
      'This experience is built for desktop. Please open it on a laptop or PC.',
    );
    expect(COPY.narrowWindow.text).toBe('Make the window wider.');
    expect(DEVICE_CONFIG.minViewportWidth).toBe(1024);
  });
});
