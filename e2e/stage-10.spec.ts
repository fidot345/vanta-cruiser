import { expect, test, type Page } from '@playwright/test';
import { LIGHT_STUDIO_CONFIG } from '../src/config/studio.ts';
import { SCROLL_PLANS, explodedShare, holdShare } from './scroll-plan.ts';
import {
  HERO_FRAME,
  READY_TIMEOUT,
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
 * Stage 10 (session 31), the light studio behind the bike (LIGHT_STUDIO_CONFIG.enabled):
 * - a white middle that greys towards the edges, a floor that meets it without a horizon and
 *   a soft shadow under the bike;
 * - the text over the scene in dark ink (tokens.css, :root[data-studio='light']), the rest of
 *   the page in its own colours.
 * Previews in docs/previews/stage-10-*.png. The stills before this stage
 * (stage-10-before-*.png) were taken once from a build of main, so later runs keep them.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;

/** The hero, a step of the disassembly (the fuel tank) and the exploded view. */
const STILLS = [
  ['hero', 'view=threeQuarter'],
  ['tank', `scrollAt=${String(holdShare(FULL, 'tank'))}`],
  ['exploded', `scrollAt=${String(explodedShare(FULL))}`],
] as const;

/** Hero frame: the studio left of the bike from its top to the floor in front of it. */
const SIDE_STRIP: Rect = [20, 300, 380, 775];
/** Hero frame: the floor under the engine and, in the same rows, beside the bike. */
const UNDER_ENGINE: Rect = [1000, 920, 150, 15];
const FLOOR_LEFT: Rect = [60, 920, 150, 15];
const FLOOR_RIGHT: Rect = [1700, 920, 150, 15];
/** Hero frame: the studio above the bike, middle and left edge. */
const TOP_MIDDLE: Rect = [900, 20, 120, 40];
const LEFT_EDGE: Rect = [10, 520, 60, 40];

const fixture = (when: 'before' | 'after', name: string): string =>
  `/__fixtures__/${when}-${name}.png`;

async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

/** Mean luma of each row of a rect, top to bottom. */
async function rowLumas(page: Page, src: string, [x, y, w, h]: Rect): Promise<number[]> {
  const rows: number[] = [];
  for (let row = 0; row < h; row += 1) {
    rows.push(luma(meanColour(await pixels(page, src, [x, y + row, w, 1]))));
  }
  return rows;
}

test.skip(!LIGHT_STUDIO_CONFIG.enabled, 'the light studio is off (src/config/studio.ts)');

test('the light studio: a white middle, grey edges, no horizon, a soft shadow under the bike', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize(HERO_FRAME);
  for (const [name, query] of STILLS) {
    await page.goto(`/?quality=high&${query}`);
    await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
      timeout: READY_TIMEOUT,
    });
    await nextFrames(page);
    await page.screenshot({ path: `${PREVIEWS}/stage-10-${name}.png` });
  }

  await expect(page.locator('html')).toHaveAttribute('data-studio', 'light');
  const ink = await tokenColour(page, '--color-ink');
  const textOf = (selector: string): Promise<string> =>
    page.evaluate((each) => {
      const element = document.querySelector(each);
      return element === null ? '' : getComputedStyle(element).color;
    }, selector);
  expect(await textOf('.parts')).toBe(`rgb(${ink.join(', ')})`);
  /* Only the text over the scene takes the ink: the page's own text colour stays light. */
  const pageText = await page.evaluate(() => getComputedStyle(document.body).color);
  const channels = (pageText.match(/\d+/g) ?? []).map(Number);
  expect(channels.slice(0, 3).every((value) => value > 200)).toBe(true);

  await openWorkbench(
    page,
    Object.fromEntries(
      STILLS.flatMap(([name]) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-10-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-10-${name}.png`],
      ]),
    ),
  );
  await saveSheet(
    page,
    STILLS.map(([name]) => ({
      sources: [fixture('before', name), fixture('after', name)],
      frame: HERO_FRAME,
    })),
    `${PREVIEWS}/stage-10-sheet.png`,
  );

  const hero = fixture('after', 'hero');
  const colourOf = async (rect: Rect): Promise<Rgb> => meanColour(await pixels(page, hero, rect));
  const top = await colourOf(TOP_MIDDLE);
  const edge = await colourOf(LEFT_EDGE);
  const under = await colourOf(UNDER_ENGINE);
  const left = await colourOf(FLOOR_LEFT);
  const right = await colourOf(FLOOR_RIGHT);
  const rows = await rowLumas(page, hero, SIDE_STRIP);
  const jump = Math.max(...rows.slice(1).map((value, i) => Math.abs(value - (rows[i] ?? 0))));
  const floor = Math.min(luma(left), luma(right));
  await note(
    'light studio in the hero',
    [
      `studio above the bike ${rgbText(top)}, at the left edge ${rgbText(edge)}`,
      `floor under the engine ${rgbText(under)}, beside the bike ${rgbText(left)} | ${rgbText(right)}`,
      `largest step between two rows beside the bike ${jump.toFixed(2)}`,
    ].join('\n'),
  );
  // Session 31, quality high: above the bike luma 235.3, left edge 227.9; under the engine
  // 191.7 against 217.3 and 219.9 beside the bike; largest row step 0.41.
  expect(luma(top)).toBeGreaterThan(225);
  expect(luma(edge)).toBeGreaterThan(200);
  expect(luma(top)).toBeGreaterThan(luma(edge));
  for (const colour of [top, edge, left, right]) {
    expect(Math.max(...colour) - Math.min(...colour)).toBeLessThan(6);
  }
  expect(jump).toBeLessThan(1.2);
  expect(luma(under)).toBeLessThan(floor * 0.94);
  expect(luma(under)).toBeGreaterThan(floor * 0.75);
});
