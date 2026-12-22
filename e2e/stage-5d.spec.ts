import { expect, test, type Page } from '@playwright/test';
import { SCROLL_PLANS, explodedShare, holdShare } from './scroll-plan.ts';
import {
  HERO_FRAME,
  OBSIDIAN_ONLY,
  OBSIDIAN_STUDIO,
  READY_TIMEOUT,
  expectStudio,
  luma,
  meanColour,
  note,
  openWorkbench,
  pixels,
  rgbText,
  saveSheet,
  tokenColour,
  type Rect,
  type Rgb,
} from './stills.ts';

/**
 * Session 20 (stage 5d): the studio backdrop only. Black became a deep obsidian, a cold
 * blue-black sampled from a photo of obsidian (tokens.css --color-obsidian), with a soft glow
 * behind the bike (--color-obsidian-glow); the fog, the unlit floor round the pool and the
 * shade behind the parts list take the same tone, and the output is dithered against bands.
 * The previews, before | after, are drawn from stills kept in docs/previews, so later stages
 * do not rewrite them: before is main at the start of the session (stage 5c), after is the
 * end of session 20. The second test renders the four shots again and checks the studio on
 * screen: the main tone where the glow and the vignette leave it, cold and dark round the
 * bike, the glow behind it lighter but no brighter than its token, no dark ring and no light
 * halo where the floor meets the backdrop, no bands in the gradient, and the shade behind the
 * parts list in the studio's hue.
 */

const FULL = SCROLL_PLANS.full;

/**
 * Hero view, a close-up of the disassembly with the parts list, the pause of the exploded
 * view in the scroll scene, the ride-off.
 */
const SHOTS = {
  hero: 'view=threeQuarter',
  disassembly: `scrollAt=${String(holdShare(FULL, 'fork'))}`,
  explodedPause: `scrollAt=${String(explodedShare(FULL))}`,
  /* The bike is leaving the frame; the studio has begun to fade (0.83 of the exposure). */
  final: 'driveOutAt=2.2',
} as const;
type Shot = keyof typeof SHOTS;
const SHOT_IDS = Object.keys(SHOTS) as Shot[];

/** The main tone, beside the bike at mid-height, where the glow and the vignette cancel out. */
const MAIN_TONE: Rect = [1600, 260, 100, 100];

/** Empty studio round the bike in each shot, out of the glow. */
const STUDIO: Readonly<Record<Shot, readonly Rect[]>> = {
  hero: [MAIN_TONE, [60, 200, 100, 100], [1750, 100, 100, 100]],
  disassembly: [
    [1300, 150, 100, 100],
    [1450, 60, 100, 100],
  ],
  explodedPause: [
    [1300, 100, 100, 100],
    [1500, 60, 100, 100],
  ],
  final: [
    [1500, 250, 120, 120],
    [60, 120, 150, 150],
  ],
};

/** The glow behind the bike: beside the frame in the hero view, the empty studio at the end. */
const GLOW: Readonly<Partial<Record<Shot, Rect>>> = {
  hero: [480, 380, 60, 60],
  final: [900, 450, 120, 120],
};

/**
 * Columns from the backdrop down across the floor line into the floor, [x, top, bottom], and
 * the floor line: the dip finds a dark ring anywhere on the way, the hump a light halo above
 * the floor (below it the pool is meant to be bright).
 */
const SEAMS: Readonly<Partial<Record<Shot, readonly (readonly [number, number, number])[]>>> = {
  hero: [
    [150, 300, 1060],
    [300, 300, 1060],
    [1780, 300, 1060],
  ],
  final: [
    [300, 100, 1060],
    [960, 100, 1060],
    [1500, 100, 1060],
  ],
};
const FLOOR_LINE = 770;

/** The gradient of the empty studio, checked for bands. */
const GRADIENT: Readonly<Record<Shot, Rect>> = {
  hero: [150, 150, 300, 250],
  disassembly: [1100, 60, 400, 200],
  explodedPause: [200, 100, 300, 200],
  final: [200, 150, 500, 300],
};

/** Disassembly: the shade behind the parts list over the empty studio, and beside it. */
const SHADE: Rect = [1590, 330, 40, 100];
const BESIDE_SHADE: Rect = [1480, 330, 40, 100];

/**
 * Margins. At the end of the session: the main tone 0.4–0.8 off its token per channel; the
 * floor line a soft valley of up to 1.7 of luma (the vignette), and 3.4–5.9 with the floor's
 * own tone off (a dark ring); bands of identical pixels up to 14 px long, 31–38 px without the
 * dithering.
 */
const MARGIN = {
  /** Channels of the main tone off its token, of 255. */
  tone: 2,
  /** Channels of the glow above its token (no halo), of 255. */
  glow: 2,
  /** The glow lighter than the main tone by at least this much luma. */
  glowLift: 3,
  /** Dark ring or light halo along a column, luma against both neighbours 60 px away. */
  seam: 2.5,
  /** Longest run of identical pixels along a row, px. */
  band: 20,
  /** Blue to red of the shade against the studio beside it. */
  shadeHue: 0.25,
} as const;

const before = (shot: Shot): string => `docs/previews/stage-5d-before-${shot}.png`;
const after = (shot: Shot): string => `docs/previews/stage-5d-after-${shot}.png`;
const now = (shot: Shot): string => `test-results/stage-5d-${shot}.png`;

async function renderShot(page: Page, shot: Shot, path: string): Promise<void> {
  await page.setViewportSize(HERO_FRAME);
  await page.goto(`/?quality=high&${SHOTS[shot]}`);
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
  await page.screenshot({ path });
}

/** Luma of 9 × 9 px blocks every 10 px down a column. */
function profile(bytes: readonly number[], height: number): number[] {
  const values: number[] = [];
  for (let top = 0; top + 9 <= height; top += 10) {
    values.push(luma(meanColour(bytes.slice(top * 9 * 4, (top + 9) * 9 * 4))));
  }
  return values;
}

/** Longest run of identical pixels along the rows of a rect. */
function longestRun(bytes: readonly number[], width: number): number {
  let longest = 0;
  for (let row = 0; row * width * 4 < bytes.length; row += 1) {
    let run = 1;
    for (let column = 1; column < width; column += 1) {
      const k = (row * width + column) * 4;
      const same =
        bytes[k] === bytes[k - 4] && bytes[k + 1] === bytes[k - 3] && bytes[k + 2] === bytes[k - 2];
      run = same ? run + 1 : 1;
      longest = Math.max(longest, run);
    }
  }
  return longest;
}

test('before | after of the hero view, the disassembly, the exploded view and the ride-off', async ({
  page,
}) => {
  const fixtures = Object.fromEntries(
    SHOT_IDS.flatMap((shot) => [
      [`before-${shot}.png`, before(shot)],
      [`after-${shot}.png`, after(shot)],
    ]),
  );
  await openWorkbench(page, fixtures);
  const row = (shot: Shot) => ({
    sources: [`before-${shot}.png`, `after-${shot}.png`],
    frame: HERO_FRAME,
  });
  for (const shot of SHOT_IDS) {
    await saveSheet(page, [row(shot)], `docs/previews/stage-5d-${shot}.png`);
  }
  await saveSheet(page, SHOT_IDS.map(row), 'docs/previews/stage-5d-sheet.png');
});

test('the studio is a cold obsidian with a soft glow, without seams or bands', async ({ page }) => {
  test.skip(!OBSIDIAN_STUDIO, OBSIDIAN_ONLY);
  test.setTimeout(180_000);
  for (const shot of SHOT_IDS) {
    await renderShot(page, shot, now(shot));
  }
  const mainTone = await tokenColour(page, '--color-obsidian');
  const glowTone = await tokenColour(page, '--color-obsidian-glow');
  await openWorkbench(
    page,
    Object.fromEntries(SHOT_IDS.map((shot) => [`now-${shot}.png`, now(shot)])),
  );
  const colour = async (shot: Shot, rect: Rect): Promise<Rgb> =>
    meanColour(await pixels(page, `now-${shot}.png`, rect));

  const main = await colour('hero', MAIN_TONE);
  await note('main tone, hero', `${rgbText(main)} (token ${rgbText(mainTone)})`);
  main.forEach((value, channel) => {
    expect(Math.abs(value - (mainTone[channel] ?? 0))).toBeLessThanOrEqual(MARGIN.tone);
  });

  for (const shot of SHOT_IDS) {
    for (const rect of STUDIO[shot]) {
      const studio = await colour(shot, rect);
      await note(`studio, ${shot}`, `${rect.join(' ')}: ${rgbText(studio)}`);
      expectStudio(studio, mainTone, `${shot} ${rect.join(' ')}`);
    }
    const glowRect = GLOW[shot];
    if (glowRect !== undefined) {
      const glow = await colour(shot, glowRect);
      await note(`glow, ${shot}`, `${rgbText(glow)} (token ${rgbText(glowTone)})`);
      expect(luma(glow)).toBeGreaterThan(luma(main) + MARGIN.glowLift);
      glow.forEach((value, channel) => {
        expect(value).toBeLessThanOrEqual((glowTone[channel] ?? 0) + MARGIN.glow);
      });
    }
  }

  for (const shot of SHOT_IDS) {
    for (const [x, top, bottom] of SEAMS[shot] ?? []) {
      const values = profile(
        await pixels(page, `now-${shot}.png`, [x - 4, top, 9, bottom - top]),
        bottom - top,
      );
      let dip = 0;
      let halo = 0;
      for (let i = 6; i < values.length - 6; i += 1) {
        const value = values[i] ?? 0;
        const above = values[i - 6] ?? 0;
        const below = values[i + 6] ?? 0;
        dip = Math.min(dip, value - Math.min(above, below));
        if (top + i * 10 < FLOOR_LINE) {
          halo = Math.max(halo, value - Math.max(above, below));
        }
      }
      await note(
        `floor line, ${shot}, x ${String(x)}`,
        `dip ${dip.toFixed(2)}, halo ${halo.toFixed(2)}`,
      );
      expect(dip).toBeGreaterThan(-MARGIN.seam);
      expect(halo).toBeLessThan(MARGIN.seam);
    }
    const gradient = GRADIENT[shot];
    const run = longestRun(await pixels(page, `now-${shot}.png`, gradient), gradient[2]);
    await note(`bands, ${shot}`, `longest run of identical pixels ${String(run)} px`);
    expect(run).toBeLessThanOrEqual(MARGIN.band);
  }

  const shade = await colour('disassembly', SHADE);
  const beside = await colour('disassembly', BESIDE_SHADE);
  await note('shade behind the parts list', `${rgbText(shade)}, beside it ${rgbText(beside)}`);
  expect(luma(shade)).toBeLessThanOrEqual(luma(beside));
  expect(Math.abs(shade[2] / shade[0] - beside[2] / beside[0])).toBeLessThan(MARGIN.shadeHue);
});
