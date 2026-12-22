import { expect, test, type Page } from '@playwright/test';
import { SCROLL_PLANS, holdShare } from './scroll-plan.ts';
import {
  HERO_FRAME,
  OBSIDIAN_STUDIO,
  READY_TIMEOUT,
  note,
  openWorkbench,
  percent,
  saveSheet,
  tones,
  type Rect,
} from './stills.ts';

/**
 * Stage 9 (session 30), the front wheel and its brake:
 * - the front wheel's face reads as machined metal rather than a plain grey plate: in the
 *   hero view the face right of the hub is darker, like the black face of the photo, and
 *   crossed by crisp edges (ribs, lip, hub flange);
 * - on step 19 the front brake is in sight beside the front wheel instead of behind it (the
 *   share of it in sight is checked in src/animation/shots.test.ts).
 * Previews in docs/previews/stage-9-*.png. The stills before this stage
 * (stage-9-before-*.png) were taken once from a build of main, so later runs keep them.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;

/** The hero, the front wheel's close-up (step 1) and the front brake's (step 19). */
const STILLS = [
  ['hero', 'view=threeQuarter'],
  ['wheel-front', `scrollAt=${String(holdShare(FULL, 'wheel-front'))}`],
  ['front-brake', `scrollAt=${String(holdShare(FULL, 'brake-front'))}`],
] as const;

/** The front wheel's face in the hero frame, right of the hub, between the hub and the lip. */
const FACE: Rect = [1325, 690, 55, 120];
/** Crops of the sheet: the front wheel in the hero and on its close-up. */
const HERO_WHEEL: Rect = [1090, 500, 500, 500];
const CLOSE_UP_WHEEL: Rect = [590, 330, 440, 440];

const fixture = (when: 'before' | 'after', name: string): string =>
  `/__fixtures__/${when}-${name}.png`;

async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

test('the front wheel face reads as machined metal, the front brake is in sight on step 19', async ({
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
    await page.screenshot({ path: `${PREVIEWS}/stage-9-${name}.png` });
  }

  await openWorkbench(
    page,
    Object.fromEntries(
      STILLS.flatMap(([name]) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-9-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-9-${name}.png`],
      ]),
    ),
  );
  await saveSheet(
    page,
    [
      {
        sources: [fixture('before', 'hero'), fixture('after', 'hero')],
        frame: HERO_FRAME,
        crop: HERO_WHEEL,
      },
      {
        sources: [fixture('before', 'wheel-front'), fixture('after', 'wheel-front')],
        frame: HERO_FRAME,
        crop: CLOSE_UP_WHEEL,
      },
      {
        sources: [fixture('before', 'front-brake'), fixture('after', 'front-brake')],
        frame: HERO_FRAME,
      },
    ],
    `${PREVIEWS}/stage-9-sheet.png`,
  );

  const before = await tones(page, fixture('before', 'hero'), FACE);
  const after = await tones(page, fixture('after', 'hero'), FACE);
  await note(
    'front wheel face in the hero',
    [before, after]
      .map(
        (each, i) =>
          `${i === 0 ? 'before' : 'after'}: mean luma ${each.mean.toFixed(1)}, crisp edges ${percent(each.edge)}`,
      )
      .join('\n'),
  );
  // Session 30, quality high: mean luma 99.3 before, 86.7 after; crisp edges 20.4 % and 27.2 %.
  // In the light studio of session 31 the dark metal mirrors a light room: 92.0 and 27.9 %.
  expect(after.mean).toBeLessThan(before.mean * (OBSIDIAN_STUDIO ? 0.92 : 0.97));
  expect(after.edge).toBeGreaterThan(before.edge + 0.04);
});
