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
 * Stage 10k (session 31k), the lower fairing after the photo: a glossy hollow body with four
 * large openings round a keel (src/bike/parts/lower-fairing.ts, src/bike/shared/
 * lower-fairing.ts). Previews in docs/previews/stage-10k-*.png. The stills before
 * (stage-10k-before-*.png) were taken once from a build of main at session 31h, so later runs
 * keep them. It takes the place of stage-10c.spec.ts, which measured the nose panel that this
 * body replaced; the black lacquer and its line of light are checked here.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;

const STILLS = {
  hero: ['view=threeQuarter', HERO_FRAME],
  /** The camera of the photo, in the photo's own frame. */
  reference: ['view=reference', PHOTO_FRAME],
  fairing: [`scrollAt=${String(holdShare(FULL, 'lower-fairing'))}`, HERO_FRAME],
  footpegs: [`scrollAt=${String(holdShare(FULL, 'footpegs'))}`, HERO_FRAME],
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

/** The whole frame, the fairing from the photo's camera and in the hero; then its steps. */
const ROWS: readonly SheetRow[] = [
  beside('reference', [0, 0, 1080, 1350], [0, 0, 1080, 1350]),
  beside('reference', [410, 650, 280, 370], [450, 650, 280, 370]),
  beside('hero', [410, 650, 280, 370], [950, 540, 280, 370]),
  pair('fairing', [440, 280, 960, 640]),
  pair('footpegs', [440, 240, 960, 640]),
  pair('exploded', [560, 560, 720, 340]),
];

/** Hero frame: the lower side of the body, from the footpeg's cut-out down to the edge. */
const SIDE: Rect = [1020, 805, 46, 70];
/** Hero frame: the rounded corner between the side and the openings. */
const CORNER: Rect = [1074, 600, 28, 200];
/** Hero frame: the back of the upper opening's pocket. */
const POCKET: Rect = [1096, 640, 30, 90];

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

test('the lower fairing is a gloss black body with a line of light down its corner', async ({
  page,
}) => {
  test.setTimeout(180_000);
  for (const name of NAMES) {
    await open(page, name);
    await page.screenshot({ path: `${PREVIEWS}/stage-10k-${name}.png` });
  }
  await openWorkbench(page, {
    'photo.jpg': 'docs/reference.jpg',
    ...Object.fromEntries(
      NAMES.flatMap((name) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-10k-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-10k-${name}.png`],
      ]),
    ),
  });
  await saveSheet(page, ROWS, `${PREVIEWS}/stage-10k-sheet.png`);

  const hero = fixture('after', 'hero');
  const side = await tones(page, hero, SIDE);
  const corner = await tones(page, hero, CORNER);
  const pocket = await tones(page, hero, POCKET);
  await note(
    'lower fairing in the hero',
    `side mean luma ${side.mean.toFixed(1)}, pocket ${pocket.mean.toFixed(1)}; corner: crisp ` +
      `edges ${percent(corner.edge)}, highlights ${percent(corner.bright)}, blown out ` +
      percent(corner.clip),
  );
  expect(side.mean).toBeLessThan(22);
  expect(pocket.mean).toBeLessThan(30);
  expect(corner.edge).toBeGreaterThan(0.15);
  expect(corner.clip).toBeLessThan(0.01);
});

test('the lower fairing comes off with its callout', async ({ page }) => {
  await open(page, 'fairing');
  const callout = page.locator('.callouts');
  for (const text of [
    'Lower fairing',
    'Frame-mounted chin fairing',
    'Four openings around a central keel',
    '540 mm tall, 260 mm wide',
  ]) {
    await expect(callout.getByText(text, { exact: true }).first()).toBeVisible();
  }
});
