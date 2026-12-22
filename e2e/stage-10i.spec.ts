import { expect, test, type Page } from '@playwright/test';
import { SCROLL_PLANS, explodedShare, holdShare } from './scroll-plan.ts';
import {
  HERO_FRAME,
  PHOTO_FRAME,
  READY_TIMEOUT,
  note,
  openWorkbench,
  percent,
  saveSheet,
  tones,
  type Frame,
  type Rect,
  type SheetRow,
} from './stills.ts';

/**
 * Stage 10i (session 31i), the rear of the bike after the photo: the round rear fender close
 * over the tyre, the low solo seat that runs out on it, and the painted bridge that closes the
 * junction of the seat and the tank (src/bike/shared/fender.ts, src/bike/parts/seat.ts).
 * Previews in docs/previews/stage-10i-*.png. The stills before (stage-10i-before-*.png) were
 * taken once from a build of main at session 31d, so later runs keep them.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;

const STILLS = {
  hero: ['view=threeQuarter', HERO_FRAME],
  /** The camera of the photo, in the photo's own frame. */
  reference: ['view=reference', PHOTO_FRAME],
  seat: [`scrollAt=${String(holdShare(FULL, 'seat'))}`, HERO_FRAME],
  fender: [`scrollAt=${String(holdShare(FULL, 'fender-rear'))}`, HERO_FRAME],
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

const ROWS: readonly SheetRow[] = [
  beside('reference', [0, 0, 1080, 1350], [0, 0, 1080, 1350]),
  beside('reference', [0, 540, 420, 300], [0, 540, 420, 300]),
  beside('reference', [250, 550, 160, 110], [230, 540, 200, 137.5]),
  beside('hero', [0, 560, 420, 262.5], [590, 500, 480, 300]),
];

/** Hero frame: between the tail of the tank, the seat and the air cleaner. */
const JUNCTION: Rect = [866, 511, 104, 14];

async function still(page: Page, name: Still): Promise<void> {
  const [query, frame] = STILLS[name];
  await page.setViewportSize(frame);
  await page.goto(`/?quality=high&${query}`);
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await page.screenshot({ path: `${PREVIEWS}/stage-10i-${name}.png` });
}

test('the seat, the fender and the junction with the tank follow the photo', async ({ page }) => {
  test.setTimeout(180_000);
  for (const name of NAMES) {
    await still(page, name);
  }
  await openWorkbench(page, {
    'photo.jpg': 'docs/reference.jpg',
    ...Object.fromEntries(
      NAMES.flatMap((name) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-10i-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-10i-${name}.png`],
      ]),
    ),
  });
  await saveSheet(page, ROWS, `${PREVIEWS}/stage-10i-sheet.png`);

  /* The studio no longer shows through between the tank, the seat and the air cleaner. */
  const before = await tones(page, fixture('before', 'hero'), JUNCTION);
  const after = await tones(page, fixture('after', 'hero'), JUNCTION);
  await note(
    'junction',
    `studio seen through it: ${percent(before.bright)} before, ${percent(after.bright)} after`,
  );
  expect(before.bright).toBeGreaterThan(0.2);
  expect(after.bright).toBeLessThan(0.05);
});

test('the seat and the rear fender still come off with their callouts', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(HERO_FRAME);
  for (const [name, title, fact] of [
    ['seat', 'Seat', '660 mm seat height'],
    ['fender', 'Rear fender', '274 mm wide, 12 mm over the tyre'],
  ] as const) {
    await page.goto(`/?quality=high&${STILLS[name][0]}`);
    await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
      timeout: READY_TIMEOUT,
    });
    const callout = page.locator('.callouts');
    await expect(callout.getByText(title, { exact: true }).first()).toBeVisible();
    await expect(callout.getByText(fact, { exact: true }).first()).toBeVisible();
  }
});
