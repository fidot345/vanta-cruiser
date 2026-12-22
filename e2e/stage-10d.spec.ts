import { expect, test, type Page } from '@playwright/test';
import { SCROLL_PLANS, explodedShare, holdShare } from './scroll-plan.ts';
import { HERO_FRAME, READY_TIMEOUT, note, openWorkbench, saveSheet, type Rect } from './stills.ts';

/**
 * Stage 10d (session 31d), the steps along the edges of the parts, in the air and as a whole:
 * the samples of a pixel are averaged by their tone (src/scene/edge-resolve.ts), the glow is
 * drawn with the scene (src/scene/glow.ts) and the depth of field at full resolution
 * (src/scene/focus-blur.ts).
 * Previews in docs/previews/stage-10d-*.png. The stills before (stage-10d-before-*.png) were
 * taken once from a build of session 31c-2, so later runs keep them.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;
const EXPLODED = `scrollAt=${String(explodedShare(FULL))}`;

/** The hero, the exploded view and the engine's close-up at the starter (step 32). */
const STILLS = [
  ['hero', 'view=threeQuarter'],
  ['exploded', EXPLODED],
  ['starter', `scrollAt=${String(holdShare(FULL, 'starter'))}`],
] as const;
type Still = (typeof STILLS)[number][0];

/** Rows of the sheet: the frames whole, then the edges close. */
const ROWS: readonly (readonly [Still, Rect])[] = [
  ['hero', [0, 0, HERO_FRAME.width, HERO_FRAME.height]],
  ['exploded', [0, 0, HERO_FRAME.width, HERO_FRAME.height]],
  ['starter', [0, 0, HERO_FRAME.width, HERO_FRAME.height]],
  ['exploded', [700, 140, 280, 160]],
  ['exploded', [1160, 730, 280, 160]],
  ['hero', [900, 100, 280, 160]],
  ['starter', [720, 200, 280, 160]],
];

/**
 * A straight edge of a dark part over the light studio: lines `from` … `from + count` across
 * it (rows for `across: 'x'`, columns for 'y'), each scanned from `start` for `reach` pixels
 * (negative: backwards) out of the studio into the part.
 */
interface Edge {
  across: 'x' | 'y';
  from: number;
  count: number;
  start: number;
  reach: number;
}

const EDGES: Readonly<Record<Still, Edge>> = {
  /** The left upright of the bar. */
  hero: { across: 'x', from: 150, count: 100, start: 970, reach: 60 },
  /** The same upright, up in the air. */
  exploded: { across: 'x', from: 192, count: 56, start: 815, reach: 50 },
  /** The lower edge of the black tube behind the engine, right of the round cover. */
  starter: { across: 'y', from: 800, count: 160, start: 415, reach: -100 },
};

/** The same two edges on the thicker, bowed bar of session 31h; the stills before keep theirs. */
const EDGES_AFTER: Readonly<Record<Still, Edge>> = {
  ...EDGES,
  hero: { across: 'x', from: 150, count: 100, start: 940, reach: 80 },
  exploded: { across: 'x', from: 185, count: 70, start: 924, reach: 40 },
};

/**
 * How far the edge strays from a straight line, RMS in pixels: on every line across it, the
 * place where the light falls to half the studio's, between two pixels. It is measured in
 * linear light, where a half-covered pixel is half-way. A smoothed edge keeps to the line; one
 * that steps from pixel to pixel strays by 0.29, the RMS of a one-pixel sawtooth.
 */
async function edgeSteps(page: Page, src: string, edge: Edge): Promise<number> {
  return page.evaluate(
    async ({ src, edge }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      if (context === null) {
        throw new Error('2d canvas unavailable');
      }
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, image.width, image.height);
      const light = (value = 0): number => {
        const v = value / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      const luma = (line: number, at: number): number => {
        const [x, y] = edge.across === 'x' ? [at, line] : [line, at];
        const k = (y * image.width + x) * 4;
        return 0.2126 * light(data[k]) + 0.7152 * light(data[k + 1]) + 0.0722 * light(data[k + 2]);
      };
      const step = Math.sign(edge.reach);
      const places: number[] = [];
      for (let line = edge.from; line < edge.from + edge.count; line += 1) {
        const half = luma(line, edge.start) / 2;
        let at = edge.start;
        while (luma(line, at) > half && at !== edge.start + edge.reach) {
          at += step;
        }
        const [outside, inside] = [luma(line, at - step), luma(line, at)];
        if (inside > half || at === edge.start) {
          throw new Error(`No edge on line ${String(line)}`);
        }
        places.push(at - step + (step * (outside - half)) / (outside - inside));
      }
      const mean = (values: readonly number[]): number =>
        values.reduce((sum, value) => sum + value, 0) / values.length;
      /* The part may bend a little over the edge: a parabola, not a line, is taken off. */
      const middle = (places.length - 1) / 2;
      const t = places.map((_, index) => (index - middle) / middle);
      const t2 = t.map((value) => value * value);
      const centre = mean(t2);
      const curve = t2.map((value) => value - centre);
      const dot = (a: readonly number[], b: readonly number[]): number =>
        mean(a.map((value, index) => value * (b[index] ?? 0)));
      const level = mean(places);
      const slope = dot(places, t) / dot(t, t);
      const bend = dot(places, curve) / dot(curve, curve);
      return Math.sqrt(
        mean(
          places.map(
            (place, index) =>
              (place - level - slope * (t[index] ?? 0) - bend * (curve[index] ?? 0)) ** 2,
          ),
        ),
      );
    },
    { src, edge },
  );
}

/**
 * Largest stray of a smoothed edge, pixels, on every tier: what a perfect straight edge shows
 * with two or four samples a pixel (0.14 … 0.16). With one it is 0.29.
 */
const SMOOTH = 0.15;

async function still(page: Page, tier: string, query: string, path: string): Promise<void> {
  await page.goto(`/?quality=${tier}&${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await page.screenshot({ path });
}

const fixture = (name: string): string => `/__fixtures__/${name}.png`;

test('the edges of the parts are smooth, in the air, in focus and out of it', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize(HERO_FRAME);
  for (const [name, query] of STILLS) {
    await still(page, 'high', query, `${PREVIEWS}/stage-10d-${name}.png`);
  }
  await openWorkbench(
    page,
    Object.fromEntries(
      STILLS.flatMap(([name]) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-10d-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-10d-${name}.png`],
      ]),
    ),
  );
  for (const [name] of STILLS) {
    const before = await edgeSteps(page, fixture(`before-${name}`), EDGES[name]);
    const after = await edgeSteps(page, fixture(`after-${name}`), EDGES_AFTER[name]);
    await note(`edge, ${name}`, `stray ${before.toFixed(3)} px before, ${after.toFixed(3)} after`);
    /* The limit tells the two apart: the stills before do not keep it. */
    expect.soft(before, `${name}, before`).toBeGreaterThan(SMOOTH);
    expect.soft(after, name).toBeLessThan(SMOOTH);
  }
  await saveSheet(
    page,
    ROWS.map(([name, crop]) => ({
      sources: [fixture(`before-${name}`), fixture(`after-${name}`)],
      frame: HERO_FRAME,
      crop,
    })),
    `${PREVIEWS}/stage-10d-sheet.png`,
  );
});

test('the edges stay smooth on the tiers a slower machine steps down to', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize(HERO_FRAME);
  const files = { medium: testInfo.outputPath('medium.png'), low: testInfo.outputPath('low.png') };
  for (const tier of ['medium', 'low'] as const) {
    await still(page, tier, EXPLODED, files[tier]);
  }
  await openWorkbench(page, { 'medium.png': files.medium, 'low.png': files.low });
  for (const tier of ['medium', 'low'] as const) {
    const stray = await edgeSteps(page, fixture(tier), EDGES_AFTER.exploded);
    await note(`edge, ${tier}`, `stray ${stray.toFixed(3)} px`);
    expect.soft(stray, tier).toBeLessThan(SMOOTH);
  }
});
