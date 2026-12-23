import tokensCss from '../styles/tokens.css?raw';
import { describe, expect, it } from 'vitest';
import { revealAmount } from '../animation/studio-reveal.ts';
import { TEST_COLORS } from '../bike/test-utils.ts';
import { LIGHT_STUDIO_CONFIG } from '../config/studio.ts';
import { studioMixValues } from '../scene/studio-look.ts';
import { createStudioText, textTurn } from './studio-text.ts';

const { full, reduced, text } = LIGHT_STUDIO_CONFIG.reveal;

/** Red, green, blue and alpha, 0…1. */
type Rgba = readonly [number, number, number, number];

/** A `#rrggbb` or `rgb(r g b / a)` token of :root. */
function token(name: string): Rgba {
  const value = new RegExp(`${name}:\\s*([^;]+);`).exec(tokensCss)?.[1] ?? '';
  const hex = /^#([0-9a-f]{6})$/.exec(value)?.[1];
  const channels =
    hex === undefined
      ? (value.match(/[\d.]+/g) ?? []).map(Number)
      : [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const [r = Number.NaN, g = Number.NaN, b = Number.NaN, a = 1] = channels;
  return [r / 255, g / 255, b / 255, a];
}

/** CSS `color-mix(in srgb, a share, b)`: premultiplied by the alphas. */
function mix(a: Rgba, share: number, b: Rgba): Rgba {
  const alpha = a[3] * share + b[3] * (1 - share);
  const channel = (i: 0 | 1 | 2): number =>
    (a[i] * a[3] * share + b[i] * b[3] * (1 - share)) / alpha;
  return [channel(0), channel(1), channel(2), alpha];
}

const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (c: readonly number[]): number =>
  0.2126 * linear(c[0] ?? 0) + 0.7152 * linear(c[1] ?? 0) + 0.0722 * linear(c[2] ?? 0);
function contrast(colour: Rgba, ground: readonly number[]): number {
  const shown = [0, 1, 2].map(
    (i) => (colour[i] ?? 0) * colour[3] + (ground[i] ?? 0) * (1 - colour[3]),
  );
  const [high = 0, low = 0] = [luminance(shown), luminance(ground)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

/** The hero's title, its byline and its rule at a share of the change, as tokens.css mixes them. */
function heroText(amount: number): Record<string, Rgba> {
  const turn = textTurn(amount, text);
  const main = mix(token('--color-ink'), turn.ink, token('--color-text'));
  const quiet = (ink: string, light: string): Rgba =>
    mix(main, turn.full, mix(token(ink), turn.ink, token(light)));
  return {
    title: main,
    byline: quiet('--color-ink-muted', '--color-text-muted'),
    rule: quiet('--color-copper-deep', '--color-copper'),
  };
}

const STEPS = Array.from({ length: 201 }, (_, i) => i / 200);
const from = text.turnAt - text.turnWidth / 2;
const to = text.turnAt + text.turnWidth / 2;

describe('the text while the studio turns light', () => {
  it('reads on the studio all the way, at 3.9 : 1 or more, but for the turn itself', () => {
    for (const amount of STEPS.filter((each) => each <= from || each >= to)) {
      const { base, glow } = studioMixValues(amount, TEST_COLORS);
      for (const tone of [base, glow]) {
        const { r, g, b } = tone.clone().convertLinearToSRGB();
        for (const [name, colour] of Object.entries(heroText(amount))) {
          expect(contrast(colour, [r, g, b]), `${name} at ${String(amount)}`).toBeGreaterThan(3.9);
        }
      }
    }
  });

  it('turns fast, in less than a fifth of a second, and without a jump', () => {
    for (const plan of [full, reduced]) {
      const times = Array.from(
        { length: 2001 },
        (_, i) => (i / 2000) * (plan.delay + plan.duration),
      );
      const turning = times.filter((time) => {
        const amount = revealAmount(plan, time);
        return amount > from && amount < to;
      });
      const seconds = (turning.at(-1) ?? 0) - (turning[0] ?? 0);
      expect(seconds).toBeLessThan(0.2);
      /* At least six frames at 60 Hz. */
      expect(seconds).toBeGreaterThan(0.1);
    }
  });

  it('starts and ends at the palettes themselves', () => {
    expect(textTurn(0, text)).toEqual({ ink: 0, full: 0, fullHint: 1 });
    expect(textTurn(1, text)).toEqual({ ink: 1, full: 0, fullHint: 0 });
    /* The hint keeps the full tone until the turn, over the lit floor. */
    expect(textTurn(from, text).fullHint).toBe(1);
    expect(textTurn(text.turnAt, text).full).toBe(1);
  });
});

/** A layer in name only: what the text writes to it. */
class FakeLayer {
  readonly dataset: DOMStringMap = {};
  readonly written = new Map<string, string>();
  readonly style = {
    setProperty: (name: string, value: string) => {
      this.written.set(name, value);
    },
    removeProperty: (name: string) => {
      this.written.delete(name);
    },
  };
}

describe('createStudioText', () => {
  const setUp = () => {
    const root = new FakeLayer();
    const hero = new FakeLayer();
    const parts = new FakeLayer();
    const ui = {
      querySelectorAll: (selector: string) => (selector === '.hero' ? [hero] : [parts]),
    };
    const set = createStudioText(
      ui as unknown as ParentNode,
      text,
      root as unknown as HTMLElement,
    ).set;
    return { root, hero, parts, set };
  };

  it('writes the shares to the hero alone until the visitor scrolls into the scene', () => {
    const { root, hero, parts, set } = setUp();
    set(0);
    expect(root.dataset.studio).toBe('dark');
    set(0.3);
    expect(root.dataset.studio).toBe('dark');
    expect(root.written.size).toBe(0);
    expect(hero.written.get('--studio-ink')).toBe('0.0%');
    expect(hero.written.get('--studio-full-hint')).toBe('100.0%');
    expect(parts.written.size).toBe(0);
    root.dataset.phase = 'hero';
    set(0.4);
    expect(parts.written.size).toBe(0);
    root.dataset.phase = 'disassembly';
    set(0.8);
    expect(parts.written.get('--studio-ink')).toBe('100.0%');
  });

  it('leaves nothing behind at either end', () => {
    const { root, hero, parts, set } = setUp();
    root.dataset.phase = 'disassembly';
    for (const [end, state] of [
      [1, 'light'],
      [0, 'dark'],
    ] as const) {
      set(0.5);
      set(end);
      expect(root.dataset.studio).toBe(state);
      expect(hero.written.size + parts.written.size).toBe(0);
    }
  });
});
