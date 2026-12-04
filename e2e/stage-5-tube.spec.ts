import { test } from '@playwright/test';
import { HERO_FRAME, openWorkbench, saveSheet, type Rect } from './stills.ts';

/**
 * Session 16: the slanted tube right of the engine in the hero view, from the forward peg up
 * towards the fork, in the gloss black of the tank. A ray from the hero camera finds it: the
 * front exhaust header with its heat shield (docs/previews/stage-5-tube-probe.png marks it
 * over the frame, next to the frame down tube and the copper parts behind it). The previews,
 * before | after, are drawn from stills kept in docs/previews, so later stages do not rewrite
 * them: before is the end of session 15 (stage-5a-after-threeQuarter.png), after is the end
 * of this change (stage-5-tube-after-threeQuarter.png). The tank paint mirrors the studio
 * strips along the whole tube, so the third column shows, for the customer's choice, the
 * same tube in the deep gloss of the rocker boxes (stage-5-tube-variant-threeQuarter.png,
 * rendered once with that material; not in the code).
 *
 * Session 17, by the customer's choice: the tank paint stays on the front header, and the
 * rear header with its shield takes it too. Before | after of the exhaust close-up and of
 * the exploded view, from stills kept in docs/previews (stage-5-rear-header-*.png).
 */

/** The tube with the forward peg, the pushrods and the rocker box behind it. */
const TUBE: Rect = [820, 470, 360, 380];

const FIXTURES: Readonly<Record<string, string>> = {
  'before.png': 'docs/previews/stage-5a-after-threeQuarter.png',
  'after.png': 'docs/previews/stage-5-tube-after-threeQuarter.png',
  'variant.png': 'docs/previews/stage-5-tube-variant-threeQuarter.png',
};

test('before | after | variant of the slanted tube by the forward peg in the hero view', async ({
  page,
}) => {
  await openWorkbench(page, FIXTURES);
  const sources = ['before.png', 'after.png', 'variant.png'];
  await saveSheet(page, [{ sources, frame: HERO_FRAME }], 'docs/previews/stage-5-tube-hero.png');
  await saveSheet(
    page,
    [{ sources, frame: HERO_FRAME, crop: TUBE }],
    'docs/previews/stage-5-tube.png',
  );
});

/** Both headers in the exhaust close-up (?view=closeExhaust) and in the exploded view. */
const HEADERS_CLOSE: Rect = [880, 240, 700, 540];
const HEADERS_EXPLODED: Rect = [360, 620, 620, 300];

test('before | after of the rear exhaust header in the tank paint', async ({ page }) => {
  const still = (when: string, view: string): string =>
    `docs/previews/stage-5-rear-header-${when}-${view}.png`;
  await openWorkbench(page, {
    'close-before.png': still('before', 'closeExhaust'),
    'close-after.png': still('after', 'closeExhaust'),
    'exploded-before.png': still('before', 'exploded'),
    'exploded-after.png': still('after', 'exploded'),
  });
  await saveSheet(
    page,
    [
      { sources: ['close-before.png', 'close-after.png'], frame: HERO_FRAME, crop: HEADERS_CLOSE },
      {
        sources: ['exploded-before.png', 'exploded-after.png'],
        frame: HERO_FRAME,
        crop: HEADERS_EXPLODED,
      },
    ],
    'docs/previews/stage-5-rear-header.png',
  );
});
