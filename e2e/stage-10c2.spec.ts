import { expect, test, type Page } from '@playwright/test';
import { SCROLL_PLANS, explodedShare, holdShare } from './scroll-plan.ts';
import {
  HERO_FRAME,
  READY_TIMEOUT,
  note,
  openWorkbench,
  percent,
  saveSheet,
  tones,
  type Rect,
} from './stills.ts';

/**
 * Stage 10c-2 (session 31c-2), the parts that were built inside out: the exhaust headers, the
 * bar, the levers, cables, hoses, the belt and the rest of what `sweep` builds
 * (src/bike/geometry.ts) show their outside, and the coats of the bar, the belt guard and the
 * levers are softened to it (BIKE_MATERIAL_CONFIG.lacquer and leverChrome).
 * Previews in docs/previews/stage-10c2-*.png. The stills before (stage-10c2-before-*.png) were
 * taken once from a build of session 31c, so later runs keep them.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;

/** The hero, the exploded view and the close-ups of the headers (step 14) and the bar (step 8). */
const STILLS = [
  ['hero', 'view=threeQuarter'],
  ['exploded', `scrollAt=${String(explodedShare(FULL))}`],
  ['headers', `scrollAt=${String(holdShare(FULL, 'exhaust-headers'))}`],
  ['handlebar', `scrollAt=${String(holdShare(FULL, 'handlebar'))}`],
] as const;
type Still = (typeof STILLS)[number][0];

/** Rows of the sheet: the hero and the exploded view whole, then the pipes and the bar close. */
const ROWS: readonly (readonly [Still, Rect])[] = [
  ['hero', [0, 0, HERO_FRAME.width, HERO_FRAME.height]],
  ['exploded', [0, 0, HERO_FRAME.width, HERO_FRAME.height]],
  ['headers', [580, 380, 520, 360]],
  ['hero', [760, 420, 360, 250]],
  ['handlebar', [540, 360, 440, 260]],
  ['hero', [740, 80, 560, 240]],
];

/** Headers close-up: the lower run of the front header, clear of the lamp's highlight. */
const PIPE: Rect = [700, 700, 70, 28];
/** Hero frame: the right upright of the bar, which session 31h made thicker and bowed. */
const UPRIGHT: Readonly<Record<'before' | 'after', Rect>> = {
  before: [1000, 195, 8, 20],
  after: [990, 195, 8, 20],
};
/** Handlebar close-up: the grip end, where the lamp burnt out before the coat was softened. */
const BAR_END: Rect = [585, 480, 60, 45];

const fixture = (when: 'before' | 'after', name: Still): string =>
  `/__fixtures__/${when}-${name}.png`;

async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

test('the pipes and the bar show their outside: black with highlights, not grey, not burnt out', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize(HERO_FRAME);
  for (const [name, query] of STILLS) {
    await page.goto(`/?quality=high&${query}`);
    await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
      timeout: READY_TIMEOUT,
    });
    await nextFrames(page);
    await page.screenshot({ path: `${PREVIEWS}/stage-10c2-${name}.png` });
  }

  await openWorkbench(
    page,
    Object.fromEntries(
      STILLS.flatMap(([name]) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-10c2-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-10c2-${name}.png`],
      ]),
    ),
  );
  await saveSheet(
    page,
    ROWS.map(([name, crop]) => ({
      sources: [fixture('before', name), fixture('after', name)],
      frame: HERO_FRAME,
      crop,
    })),
    `${PREVIEWS}/stage-10c2-sheet.png`,
  );

  const measure = async (when: 'before' | 'after') => ({
    pipe: await tones(page, fixture(when, 'headers'), PIPE),
    upright: await tones(page, fixture(when, 'hero'), UPRIGHT[when]),
    end: await tones(page, fixture(when, 'handlebar'), BAR_END),
  });
  const before = await measure('before');
  const after = await measure('after');
  await note(
    'pipes and bar',
    [before, after]
      .map(
        ({ pipe, upright, end }, i) =>
          `${i === 0 ? 'before' : 'after'}: front header mean luma ${pipe.mean.toFixed(1)}, ` +
          `upright of the bar ${upright.mean.toFixed(1)}, ` +
          `blown out at the grip end ${percent(end.clip)}`,
      )
      .join('\n'),
  );
  expect(after.pipe.mean).toBeLessThan(before.pipe.mean * 0.6);
  expect(after.upright.mean).toBeLessThan(before.upright.mean * 0.6);
  expect(after.end.clip).toBeLessThan(0.04);
});
