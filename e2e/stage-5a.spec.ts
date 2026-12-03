import { expect, test, type Page } from '@playwright/test';
import {
  HERO_FRAME,
  note,
  openWorkbench,
  percent,
  renderView,
  saveSheet,
  type Rect,
  type SheetRow,
} from './stills.ts';

/**
 * Session 15 (stage 5a): the copper glow in the hero view after the drive-in. The copper rim
 * light behind left is gone, the copper studio strip starts 1.7 m up and the zone under the
 * tank and over the cylinders is deep gloss. The previews, before | after, are drawn from
 * stills kept in docs/previews, so later stages do not rewrite them: before is the end of
 * session 11 (stage-3g-shape-after-threeQuarter.png; the start of session 15 rendered the
 * same frame within noise), after is the end of session 15 (stage-5a-after-*.png, also the
 * base of the lighting check in stage-3f.spec.ts). The second test renders the hero view and
 * checks that the copper stays off the three places.
 */

/** The places marked on the hero-view screenshot, and the context shown around each. */
const PLACES = {
  /* The far end of the bar by the headlight: lever, switch, grip and mirror stem. */
  bar: { zone: [1140, 140, 160, 180], crop: [1070, 100, 300, 270] },
  /* The rear edge of the tank, on the left of the frame. The zone stops 10 px short of the
     air cleaner band under the tank, which draws its own thin copper line there. */
  'tank-edge': { zone: [800, 330, 120, 190], crop: [760, 300, 240, 260] },
  /* Under the tank and over the cylinders: the front rocker box, its rib and housing, the
     tank mounting tab. The copper edging of the rocker box and the tank stays copper. */
  'under-tank': { zone: [945, 480, 190, 110], crop: [880, 430, 320, 210] },
} as const satisfies Record<string, { zone: Rect; crop: Rect }>;
type Place = keyof typeof PLACES;
const PLACE_IDS = Object.keys(PLACES) as Place[];

/**
 * Share of copper pixels at most, by place. At the start of the session: bar 4.7 %, tank
 * edge 0.3 %, under the tank 12.7 %; at the end: 0.6 %, 0 % and 2.5 % (the copper parts).
 */
const MAX_COPPER: Readonly<Record<Place, number>> = {
  bar: 0.01,
  'tank-edge': 0,
  'under-tank': 0.03,
};

const FIXTURES: Readonly<Record<string, string>> = {
  'before.png': 'docs/previews/stage-3g-shape-after-threeQuarter.png',
  'after.png': 'docs/previews/stage-5a-after-threeQuarter.png',
};

/** Copper pixel: red over 40, well above green and far above blue (session 14 rule). */
async function copperShare(page: Page, src: string, rect: Rect): Promise<number> {
  return page.evaluate(
    async ({ src, rect }) => {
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
      const [x, y, w, h] = rect;
      const data = context.getImageData(x, y, w, h).data;
      let copper = 0;
      for (let k = 0; k < data.length; k += 4) {
        const r = data[k] ?? 0;
        const g = data[k + 1] ?? 0;
        const b = data[k + 2] ?? 0;
        copper += r > 40 && r > 1.18 * g && r > 1.6 * b ? 1 : 0;
      }
      return copper / (w * h);
    },
    { src, rect },
  );
}

test('before | after of the hero view, the bar end, the tank edge and the zone under the tank', async ({
  page,
}) => {
  await openWorkbench(page, FIXTURES);
  const sources = ['before.png', 'after.png'];
  await saveSheet(page, [{ sources, frame: HERO_FRAME }], 'docs/previews/stage-5a-hero.png');
  for (const place of PLACE_IDS) {
    const row: SheetRow = { sources, frame: HERO_FRAME, crop: PLACES[place].crop };
    await saveSheet(page, [row], `docs/previews/stage-5a-${place}.png`);
  }
});

test('the hero view keeps copper off the bar end, the tank edge and the zone under the tank', async ({
  page,
}) => {
  const still = 'test-results/stage-5a-threeQuarter.png';
  await renderView(page, 'threeQuarter', HERO_FRAME, still);
  await openWorkbench(page, { 'now.png': still, ...FIXTURES });
  for (const place of PLACE_IDS) {
    const { zone } = PLACES[place];
    const before = await copperShare(page, 'before.png', zone);
    const now = await copperShare(page, 'now.png', zone);
    await note(`copper, ${place}`, `before ${percent(before)}, now ${percent(now)}`);
    expect(now).toBeLessThanOrEqual(MAX_COPPER[place]);
  }
});
