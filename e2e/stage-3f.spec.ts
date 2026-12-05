import { expect, test } from '@playwright/test';
import {
  DESKTOP_FRAME,
  HERO_FRAME,
  PHOTO_FRAME,
  note,
  openWorkbench,
  percent,
  renderView,
  tones,
  type Frame,
  type Rect,
} from './stills.ts';

/**
 * Stage 3f (lighting) check, kept as a guard against lighting regressions. The big soft top
 * light over the bike, its reflection and its pool on the floor make the bike read. The base
 * is the end of session 19 (docs/previews/stage-5c-after-*.png): the accent lights on the left
 * face the camera of the left close-up, fill its shadows and light up the grille of the side
 * cover, which took 1.2 points of crisp edges there, more than the margin, while the near-black
 * share of the bike fell by 3 to 22 points, so the end of session 15 (stage-5a-after-*.png)
 * could no longer serve. That base had replaced the end of session 11 when the copper rim
 * light behind left went. In every view of the scenario the bike must not turn darker or
 * duller than there, the lacquer keeps its deep black, the background stays black and the pool
 * under the bike stays lit and fades into the dark at the edges. The stage 3f previews
 * (3e | 3f) are final and are no longer rewritten.
 */

const SHOTS = {
  reference: PHOTO_FRAME,
  threeQuarter: HERO_FRAME,
  profile: DESKTOP_FRAME,
  closeLowerEngine: DESKTOP_FRAME,
  closeLowerEngineLeft: DESKTOP_FRAME,
  exploded: DESKTOP_FRAME,
} as const satisfies Record<string, Frame>;
type Shot = keyof typeof SHOTS;
const SHOT_IDS = Object.keys(SHOTS) as Shot[];

/** The bike in each frame (the floor below it left out in the close-ups). */
const BIKE: Readonly<Record<Shot, Rect>> = {
  reference: [0, 150, 1080, 960],
  threeQuarter: [560, 95, 980, 895],
  profile: [320, 185, 790, 485],
  closeLowerEngine: [0, 0, 1440, 620],
  closeLowerEngineLeft: [0, 0, 1440, 620],
  exploded: [300, 100, 900, 720],
};

/** Empty studio above the bike: it must stay black. */
const BACKGROUND: Readonly<Partial<Record<Shot, Rect>>> = {
  reference: [800, 0, 280, 300],
  threeQuarter: [0, 0, 400, 400],
  profile: [0, 0, 300, 300],
  exploded: [0, 0, 250, 250],
};

/** The tank side, lacquer with its strip highlights. */
const TANK: Readonly<Partial<Record<Shot, Rect>>> = {
  reference: [330, 455, 190, 110],
  threeQuarter: [860, 340, 170, 110],
};

/** The engine bay, as checked since stage 3d: no black hole. */
const ENGINE_BAY: Readonly<Partial<Record<Shot, Rect>>> = {
  reference: [200, 660, 340, 200],
  threeQuarter: [760, 560, 300, 260],
};

/** Profile view: the floor under the bike, between the tyres, and at both frame edges. */
const POOL = {
  centre: [560, 680, 320, 50],
  edges: [
    [0, 780, 180, 120],
    [1260, 780, 180, 120],
  ],
} as const satisfies { centre: Rect; edges: readonly Rect[] };

/**
 * How far a render may drift from the base. Two renders of the same build differ by less
 * than 0.05 points of near-black share, 2 % of the highlight share and 0.1 of luma, so the
 * margins are far above noise and far below the 6–15 points the top light added in 3f.
 */
const TOLERANCE = {
  /** Near-black share of the bike or the engine bay may grow by at most 1 point. */
  dark: 0.01,
  /** Highlights and crisp edges keep at least 90 % of the base and lose at most 1 point. */
  bright: 0.9,
  edge: 0.01,
  /** Mean luma of the floor pool may drop by at most 5 of 255. */
  pool: 5,
} as const;

const now = (shot: Shot): string => `test-results/stage-3f-${shot}.png`;
/* The hero still of stage 5c is the three-quarter view in the same frame. */
const baseOf = (shot: Shot): string =>
  `docs/previews/stage-5c-after-${shot === 'threeQuarter' ? 'hero' : shot}.png`;

const FIXTURES: Readonly<Record<string, string>> = Object.fromEntries(
  SHOT_IDS.flatMap((shot) => [
    [`base-${shot}.png`, baseOf(shot)],
    [`now-${shot}.png`, now(shot)],
  ]),
);

test('the top light brightens the bike and keeps the black gloss and the dark studio', async ({
  page,
}) => {
  test.setTimeout(240_000);
  for (const shot of SHOT_IDS) {
    await renderView(page, shot, SHOTS[shot], now(shot));
  }
  await openWorkbench(page, FIXTURES);
  for (const shot of SHOT_IDS) {
    const base = await tones(page, `base-${shot}.png`, BIKE[shot]);
    const current = await tones(page, `now-${shot}.png`, BIKE[shot]);
    await note(
      `bike, ${shot}`,
      `near-black base ${percent(base.dark)}, now ${percent(current.dark)}; ` +
        `highlights base ${percent(base.bright)}, now ${percent(current.bright)}; ` +
        `crisp edges base ${percent(base.edge)}, now ${percent(current.edge)}`,
    );
    expect(current.dark).toBeLessThanOrEqual(base.dark + TOLERANCE.dark);
    expect(current.bright).toBeGreaterThanOrEqual(base.bright * TOLERANCE.bright);
    expect(current.edge).toBeGreaterThan(base.edge - TOLERANCE.edge);
  }
  for (const shot of SHOT_IDS) {
    const rect = BACKGROUND[shot];
    if (rect !== undefined) {
      const current = await tones(page, `now-${shot}.png`, rect);
      await note(`background, ${shot}`, `mean luma ${current.mean.toFixed(1)}`);
      expect(current.mean).toBeLessThan(3);
    }
  }
  for (const shot of SHOT_IDS) {
    const rect = TANK[shot];
    if (rect !== undefined) {
      const base = await tones(page, `base-${shot}.png`, rect);
      const current = await tones(page, `now-${shot}.png`, rect);
      await note(
        `tank lacquer, ${shot}`,
        `darkest tenth below luma ${current.low.toFixed(0)} (base ${base.low.toFixed(0)}); ` +
          `highlights base ${percent(base.bright)}, now ${percent(current.bright)}`,
      );
      expect(current.low).toBeLessThan(20);
      expect(current.bright).toBeGreaterThanOrEqual(base.bright * TOLERANCE.bright);
    }
  }
  for (const shot of SHOT_IDS) {
    const rect = ENGINE_BAY[shot];
    if (rect !== undefined) {
      const base = await tones(page, `base-${shot}.png`, rect);
      const current = await tones(page, `now-${shot}.png`, rect);
      await note(
        `engine bay, ${shot}`,
        `near-black base ${percent(base.dark)}, now ${percent(current.dark)}`,
      );
      expect(current.dark).toBeLessThanOrEqual(base.dark + TOLERANCE.dark);
    }
  }
  const poolBase = await tones(page, 'base-profile.png', POOL.centre);
  const pool = await tones(page, 'now-profile.png', POOL.centre);
  const edges = await Promise.all(POOL.edges.map((rect) => tones(page, 'now-profile.png', rect)));
  const edge = Math.max(...edges.map((tone) => tone.mean));
  await note(
    'floor pool, profile',
    `under the bike base ${poolBase.mean.toFixed(1)}, now ${pool.mean.toFixed(1)}; ` +
      `frame edges ${edge.toFixed(1)}`,
  );
  expect(pool.mean).toBeGreaterThanOrEqual(poolBase.mean - TOLERANCE.pool);
  expect(edge).toBeLessThan(30);
  expect(pool.mean).toBeGreaterThan(edge * 4);
});
