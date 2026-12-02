import { test } from '@playwright/test';
import {
  DESKTOP_FRAME,
  HERO_FRAME,
  PHOTO_FRAME,
  openWorkbench,
  saveSheet,
  type Frame,
  type Rect,
  type SheetRow,
} from './stills.ts';

/**
 * Stage 3g (materials) previews, drawn from stills kept in docs/previews, so later stages do
 * not rewrite them: before is the end of stage 3f (stage-3g-before-*.png), after is the end
 * of stage 3g (stage-3g-after-*.png, also the base of the lighting check in
 * stage-3f.spec.ts). The marked sheet adds the start of session 10
 * (stage-3g-start-threeQuarter.png) for the parts marked on the hero-view screenshot.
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

/** before | after sheets; the reference view also shows the photo. */
const PREVIEWS: readonly { name: string; rows: readonly Shot[]; photo?: boolean }[] = [
  { name: 'reference', rows: ['reference'], photo: true },
  { name: 'hero', rows: ['threeQuarter'] },
  { name: 'profile', rows: ['profile'] },
  { name: 'lower-engine', rows: ['closeLowerEngine', 'closeLowerEngineLeft'] },
  { name: 'exploded', rows: ['exploded'] },
];

/**
 * Hero view, enlarged: the lower clamp over the front wheel, then the lower fairing with the
 * crankcase and the gearbox side cover by the forward peg.
 */
const MARKED: readonly Rect[] = [
  [1040, 372, 300, 140],
  [760, 530, 400, 350],
];

const FIXTURES: Readonly<Record<string, string>> = {
  'photo.jpg': 'docs/reference.jpg',
  'start-threeQuarter.png': 'docs/previews/stage-3g-start-threeQuarter.png',
  ...Object.fromEntries(
    SHOT_IDS.flatMap((shot) => [
      [`before-${shot}.png`, `docs/previews/stage-3g-before-${shot}.png`],
      [`after-${shot}.png`, `docs/previews/stage-3g-after-${shot}.png`],
    ]),
  ),
};

test('before | after of the stage 3g materials from every view of the scenario', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openWorkbench(page, FIXTURES);
  for (const preview of PREVIEWS) {
    const rows: SheetRow[] = preview.rows.map((shot) => ({
      sources: [
        ...(preview.photo === true ? ['photo.jpg'] : []),
        `before-${shot}.png`,
        `after-${shot}.png`,
      ],
      frame: SHOTS[shot],
    }));
    await saveSheet(page, rows, `docs/previews/stage-3g-${preview.name}.png`);
  }
  const marked: SheetRow[] = MARKED.map((crop) => ({
    sources: ['before-threeQuarter.png', 'start-threeQuarter.png', 'after-threeQuarter.png'],
    frame: HERO_FRAME,
    crop,
  }));
  await saveSheet(page, marked, 'docs/previews/stage-3g-marked.png');
});
