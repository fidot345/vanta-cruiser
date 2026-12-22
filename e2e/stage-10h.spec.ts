import { expect, test, type Page } from '@playwright/test';
import { SCROLL_PLANS, explodedShare, holdShare } from './scroll-plan.ts';
import {
  HERO_FRAME,
  PHOTO_FRAME,
  READY_TIMEOUT,
  luma,
  note,
  openWorkbench,
  percent,
  pixels,
  saveSheet,
  tones,
  type Frame,
  type Rect,
  type SheetRow,
} from './stills.ts';

/**
 * Stage 10h (session 31h), the handlebar after the photo: a fat 2 in tube with bowed uprights
 * and sharp welded corners that tapers to 1 in under the riser clamps and the controls
 * (src/bike/parts/handlebar.ts, src/bike/shared/handlebar.ts). Previews in
 * docs/previews/stage-10h-*.png. The stills before (stage-10h-before-*.png) were taken once
 * from a build of main at session 31i, so later runs keep them.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;

const STILLS = {
  hero: ['view=threeQuarter', HERO_FRAME],
  /** The camera of the photo, in the photo's own frame. */
  reference: ['view=reference', PHOTO_FRAME],
  handlebar: [`scrollAt=${String(holdShare(FULL, 'handlebar'))}`, HERO_FRAME],
  controls: [`scrollAt=${String(holdShare(FULL, 'controls'))}`, HERO_FRAME],
  mirrors: [`scrollAt=${String(holdShare(FULL, 'mirrors'))}`, HERO_FRAME],
  exploded: [`scrollAt=${String(explodedShare(FULL))}`, HERO_FRAME],
} as const satisfies Readonly<Record<string, readonly [string, Frame]>>;
type Still = keyof typeof STILLS;
const NAMES = Object.keys(STILLS) as Still[];

const PHOTO = '/__fixtures__/photo.jpg';
const fixture = (when: 'before' | 'after', name: Still): string =>
  `/__fixtures__/${when}-${name}.png`;

/** The photo beside the bike before and after. */
const beside = (name: Still, photo: Rect, render: Rect): SheetRow => ({
  sources: [PHOTO, fixture('before', name), fixture('after', name)],
  frame: STILLS[name][1],
  crops: [photo, render, render],
});
const pair = (name: Still, crop: Rect): SheetRow => ({
  sources: [fixture('before', name), fixture('after', name)],
  frame: STILLS[name][1],
  crop,
});

/** The whole frame, the bar, its grip end and its foot; then the steps with the bar. */
const ROWS: readonly SheetRow[] = [
  beside('reference', [0, 0, 1080, 1350], [0, 0, 1080, 1350]),
  beside('reference', [240, 150, 560, 290], [240, 140, 560, 290]),
  beside('reference', [250, 155, 280, 175], [240, 145, 280, 175]),
  beside('reference', [510, 330, 160, 90], [500, 325, 160, 90]),
  beside('hero', [240, 150, 560, 290], [740, 60, 560, 290]),
  pair('handlebar', [420, 180, 640, 480]),
  pair('controls', [420, 380, 760, 440]),
  pair('exploded', [560, 90, 640, 260]),
];

/**
 * Width of the right upright across the photo's frame, pixels, mean of its rows 250 to 350:
 * from edge to edge, half-way between the bar and what is behind it.
 */
const PHOTO_WIDTH = 35.4;
const ROWS_ACROSS = [250, 270, 290, 310, 330, 350] as const;

/** The same width in a still: the dark run between the studio on both sides of the upright. */
async function uprightWidth(page: Page, src: string): Promise<number> {
  const [from, span] = [450, 130];
  const widths: number[] = [];
  for (const row of ROWS_ACROSS) {
    const bytes = await pixels(page, src, [from, row, span, 1]);
    const values = Array.from({ length: span }, (_, i) =>
      luma([bytes[i * 4] ?? 0, bytes[i * 4 + 1] ?? 0, bytes[i * 4 + 2] ?? 0]),
    );
    const half = ((values[0] ?? 0) + (values.at(-1) ?? 0)) / 4;
    widths.push(values.filter((value) => value < half).length);
  }
  return widths.reduce((sum, width) => sum + width, 0) / widths.length;
}

/** Bar's close-up (step 8): the taper by the top corner, turned to the lamp. */
const TAPER: Rect = [600, 400, 180, 110];
/** Hero frame: the bar, the controls and the mirror on the near side. */
const NEAR_SIDE: Rect = [745, 85, 260, 215];

async function open(page: Page, name: Still): Promise<void> {
  const [query, frame] = STILLS[name];
  await page.setViewportSize(frame);
  await page.goto(`/?quality=high&${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

test('the handlebar is as thick as on the photo and does not burn out', async ({ page }) => {
  test.setTimeout(180_000);
  for (const name of NAMES) {
    await open(page, name);
    await page.screenshot({ path: `${PREVIEWS}/stage-10h-${name}.png` });
  }
  await openWorkbench(page, {
    'photo.jpg': 'docs/reference.jpg',
    ...Object.fromEntries(
      NAMES.flatMap((name) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-10h-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-10h-${name}.png`],
      ]),
    ),
  });
  await saveSheet(page, ROWS, `${PREVIEWS}/stage-10h-sheet.png`);

  const before = await uprightWidth(page, fixture('before', 'reference'));
  const after = await uprightWidth(page, fixture('after', 'reference'));
  const taper = await tones(page, fixture('after', 'handlebar'), TAPER);
  const near = await tones(page, fixture('after', 'hero'), NEAR_SIDE);
  await note(
    'handlebar',
    `upright ${PHOTO_WIDTH.toFixed(1)} px wide on the photo, ${before.toFixed(1)} before, ` +
      `${after.toFixed(1)} after; blown out: taper ${percent(taper.clip)}, hero ${percent(near.clip)}`,
  );
  expect(before).toBeLessThan(PHOTO_WIDTH * 0.6);
  expect(Math.abs(after - PHOTO_WIDTH)).toBeLessThan(PHOTO_WIDTH * 0.1);
  expect(taper.clip).toBeLessThan(0.01);
  expect(near.clip).toBeLessThan(0.002);
});

test('the bar, its controls and the mirrors come off with their callouts', async ({ page }) => {
  test.setTimeout(120_000);
  for (const [name, title, fact] of [
    ['handlebar', 'Handlebar', '2 in (51 mm) steel ape-hanger'],
    ['handlebar', 'Handlebar', 'Tapers to 1 in at the grips'],
    ['handlebar', 'Handlebar', '300 mm rise, 1,200 mm wide'],
    ['controls', 'Levers & grips', 'Ribbed rubber grips'],
    ['mirrors', 'Mirrors', '150 × 75 mm oval heads'],
  ] as const) {
    if (!page.url().includes(STILLS[name][0])) {
      await open(page, name);
    }
    const callout = page.locator('.callouts');
    await expect(callout.getByText(title, { exact: true }).first()).toBeVisible();
    await expect(callout.getByText(fact, { exact: true }).first()).toBeVisible();
  }
});
