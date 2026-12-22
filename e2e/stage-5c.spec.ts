import { expect, test, type Page } from '@playwright/test';
import { SCROLL_PLANS, explodedShare, holdShare } from './scroll-plan.ts';
import {
  HERO_FRAME,
  OBSIDIAN_ONLY,
  OBSIDIAN_STUDIO,
  READY_TIMEOUT,
  expectStudio,
  luma,
  meanColour,
  note,
  openWorkbench,
  percent,
  pixels,
  renderView,
  rgbText,
  saveSheet,
  tokenColour,
  tones,
  type Rect,
} from './stills.ts';

/**
 * Session 19 (stage 5c): light only. Two neutral accent lights on the left outline the parts
 * from behind in every view of the scroll scene, and the top light is up by an eighth. The
 * previews, before | after, are drawn from stills kept in docs/previews, so later stages do
 * not rewrite them: before is main at the start of the session (stage 5b), after is the end
 * of session 19. The second test renders the four angles again and checks them against the
 * before stills: the parts read (less near-black), nothing new is blown out, the outlines
 * are crisper, the floor away from the pool stays as dark and the studio stays dark (since
 * session 20 at its obsidian tone, not black: stage-5d.spec.ts).
 */

const FULL = SCROLL_PLANS.full;

/** Drag that turns the exploded view to the right end of its orbit, pixels. */
const ORBIT_DRAG = { from: [700, 540], by: [300, 140] } as const;

interface Angle {
  /** The hero view at rest, or a still of the scroll scene. */
  view?: string;
  scrollAt?: number;
  orbit?: boolean;
  /** The scene without the parts list on the right. */
  scene: Rect;
}

const ANGLES = {
  /* Front three-quarter, as after the drive-in. */
  hero: { view: 'threeQuarter', scene: [0, 0, 1920, 1080] },
  /* Close-up of the disassembly from the front right (70°). */
  fork: { scrollAt: holdShare(FULL, 'fork'), scene: [0, 0, 1600, 1080] },
  /* Close-up from the rear right (118°), the last of the scroll scene's cameras. */
  swingarm: { scrollAt: holdShare(FULL, 'swingarm'), scene: [0, 0, 1600, 1080] },
  /* The exploded view turned to the right end of the mouse orbit (78°, 27° up). */
  orbit: { scrollAt: explodedShare(FULL), orbit: true, scene: [0, 0, 1600, 1080] },
} as const satisfies Record<string, Angle>;
type AngleId = keyof typeof ANGLES;
const ANGLE_IDS = Object.keys(ANGLES) as AngleId[];

/**
 * Floor away from the pool in the orbit view: the lower corners. Their base is the end of
 * session 20 (stage-5d-after-orbit.png): the unlit floor took the studio's obsidian tone and
 * the corners rose 23.7 → 30.2 of luma against the stage 5b still, more than the margin.
 */
const FLOOR_BASE = 'docs/previews/stage-5d-after-orbit.png';
const FLOOR: readonly Rect[] = [
  [0, 820, 350, 260],
  [1300, 900, 300, 180],
];
/** Empty studio above the bike in the hero view. */
const BACKGROUND: Rect = [0, 0, 400, 400];

/**
 * Margins. At the end of the session the near-black share of the scene fell by 1.4 points
 * (hero) to 5 points (fork), the blown-out share stayed at 0–0.01 %, the crisp edges grew in
 * the close-ups and the orbit and held in the hero view, and the floor corners of the orbit
 * rose by 1.3 of 255.
 */
const MARGIN = {
  /** The near-black share falls by at least this much. */
  darker: 0.005,
  /** Blown-out share: at most this much above the base, and below the cap. */
  clip: 0.0005,
  clipCap: 0.001,
  /** Crisp edges in the hero view may drift by this much; elsewhere they must not drop. */
  heroEdge: 0.002,
  /** Mean luma of the floor corners may rise by at most this much of 255. */
  floor: 3,
} as const;

const before = (angle: AngleId): string => `docs/previews/stage-5c-before-${angle}.png`;
const after = (angle: AngleId): string => `docs/previews/stage-5c-after-${angle}.png`;
const now = (angle: AngleId): string => `test-results/stage-5c-${angle}.png`;

async function renderAngle(page: Page, angle: AngleId, path: string): Promise<void> {
  const settings: Angle = ANGLES[angle];
  if (settings.view !== undefined) {
    await renderView(page, settings.view, HERO_FRAME, path);
    return;
  }
  await page.setViewportSize(HERO_FRAME);
  await page.goto(`/?quality=high&scrollAt=${String(settings.scrollAt)}`);
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  if (settings.orbit === true) {
    const [x, y] = ORBIT_DRAG.from;
    const [dx, dy] = ORBIT_DRAG.by;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 20 });
    await expect(html).toHaveAttribute('data-orbit', 'drag');
    /* The orbit follows the drag with a 90 ms lag; let it settle. */
    await page.waitForTimeout(1500);
    await page.screenshot({ path });
    await page.mouse.up();
    return;
  }
  await page.screenshot({ path });
}

test('before | after of the hero view, two close-ups and the orbit of the exploded view', async ({
  page,
}) => {
  const fixtures = Object.fromEntries(
    ANGLE_IDS.flatMap((angle) => [
      [`before-${angle}.png`, before(angle)],
      [`after-${angle}.png`, after(angle)],
    ]),
  );
  await openWorkbench(page, fixtures);
  const row = (angle: AngleId) => ({
    sources: [`before-${angle}.png`, `after-${angle}.png`],
    frame: HERO_FRAME,
  });
  for (const angle of ANGLE_IDS) {
    await saveSheet(page, [row(angle)], `docs/previews/stage-5c-${angle}.png`);
  }
  await saveSheet(page, ANGLE_IDS.map(row), 'docs/previews/stage-5c-sheet.png');
});

test('the accent lights outline the parts without blowing them out or lighting the studio', async ({
  page,
}) => {
  test.skip(!OBSIDIAN_STUDIO, OBSIDIAN_ONLY);
  test.setTimeout(180_000);
  for (const angle of ANGLE_IDS) {
    await renderAngle(page, angle, now(angle));
  }
  const mainTone = await tokenColour(page, '--color-obsidian');
  const fixtures = Object.fromEntries(
    ANGLE_IDS.flatMap((angle) => [
      [`before-${angle}.png`, before(angle)],
      [`now-${angle}.png`, now(angle)],
    ]),
  );
  await openWorkbench(page, { ...fixtures, 'floor-base-orbit.png': FLOOR_BASE });
  for (const angle of ANGLE_IDS) {
    const { scene } = ANGLES[angle];
    const base = await tones(page, `before-${angle}.png`, scene);
    const current = await tones(page, `now-${angle}.png`, scene);
    await note(
      `scene, ${angle}`,
      `near-black ${percent(base.dark)} → ${percent(current.dark)}; ` +
        `blown out ${percent(base.clip)} → ${percent(current.clip)}; ` +
        `crisp edges ${percent(base.edge)} → ${percent(current.edge)}`,
    );
    expect(current.dark).toBeLessThan(base.dark - MARGIN.darker);
    expect(current.clip).toBeLessThanOrEqual(base.clip + MARGIN.clip);
    expect(current.clip).toBeLessThan(MARGIN.clipCap);
    const edgeMargin = angle === 'hero' ? MARGIN.heroEdge : 0;
    expect(current.edge).toBeGreaterThanOrEqual(base.edge - edgeMargin);
  }
  for (const [index, rect] of FLOOR.entries()) {
    const base = await tones(page, 'floor-base-orbit.png', rect);
    const current = await tones(page, 'now-orbit.png', rect);
    await note(
      `floor corner ${String(index + 1)}, orbit`,
      `mean luma ${base.mean.toFixed(1)} → ${current.mean.toFixed(1)}`,
    );
    expect(current.mean).toBeLessThanOrEqual(base.mean + MARGIN.floor);
  }
  const background = meanColour(await pixels(page, 'now-hero.png', BACKGROUND));
  await note(
    'background, hero',
    `mean ${rgbText(background)}, luma ${luma(background).toFixed(1)}`,
  );
  expectStudio(background, mainTone, 'hero');
});
