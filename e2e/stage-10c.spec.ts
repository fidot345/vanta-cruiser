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
 * Stage 10c (session 31c), the nose of the lower fairing, the tall panel behind the front
 * wheel: a polished black with a crisp line of light down its rounded edge instead of an even
 * grey (BIKE_MATERIAL_CONFIG.fairingNose, faceNormals in src/bike/geometry.ts).
 * Previews in docs/previews/stage-10c-*.png. The stills before (stage-10c-before-*.png) were
 * taken once from a build of session 31b, so later runs keep them.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;

/** The hero, the lower fairing's close-up (step 25) and the exploded view. */
const STILLS = [
  ['hero', 'view=threeQuarter'],
  ['fairing', `scrollAt=${String(holdShare(FULL, 'lower-fairing'))}`],
  ['exploded', `scrollAt=${String(explodedShare(FULL))}`],
] as const;

/** Hero frame: the broad front of the nose between the vent face and the front tyre. */
const FRONT: Rect = [1106, 600, 18, 210];
/** Hero frame: its rounded edge along the vent face. */
const EDGE: Rect = [1088, 600, 14, 210];
/** Crops of the sheet: the nose in the hero, on its close-up and in the exploded view. */
const CROPS: Readonly<Record<(typeof STILLS)[number][0], Rect>> = {
  hero: [940, 500, 420, 420],
  fairing: [660, 310, 520, 520],
  exploded: [820, 620, 260, 260],
};

const fixture = (when: 'before' | 'after', name: string): string =>
  `/__fixtures__/${when}-${name}.png`;

async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

test('the nose of the lower fairing is a polished black with a line of light, not a grey plate', async ({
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
    await page.screenshot({ path: `${PREVIEWS}/stage-10c-${name}.png` });
  }

  await openWorkbench(
    page,
    Object.fromEntries(
      STILLS.flatMap(([name]) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-10c-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-10c-${name}.png`],
      ]),
    ),
  );
  await saveSheet(
    page,
    STILLS.map(([name]) => ({
      sources: [fixture('before', name), fixture('after', name)],
      frame: HERO_FRAME,
      crop: CROPS[name],
    })),
    `${PREVIEWS}/stage-10c-sheet.png`,
  );

  const measure = async (when: 'before' | 'after') => ({
    front: await tones(page, fixture(when, 'hero'), FRONT),
    edge: await tones(page, fixture(when, 'hero'), EDGE),
  });
  const before = await measure('before');
  const after = await measure('after');
  await note(
    'nose of the lower fairing in the hero',
    [before, after]
      .map(
        ({ front, edge }, i) =>
          `${i === 0 ? 'before' : 'after'}: front mean luma ${front.mean.toFixed(1)}, ` +
          `crisp edges along the rounded edge ${percent(edge.edge)}`,
      )
      .join('\n'),
  );
  expect(after.front.mean).toBeLessThan(before.front.mean * 0.4);
  expect(after.edge.edge).toBeGreaterThan(before.edge.edge + 0.1);
});
