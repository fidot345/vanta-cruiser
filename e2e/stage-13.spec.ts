import { expect, test, type Page } from '@playwright/test';
import { LIGHT_STUDIO_CONFIG } from '../src/config/studio.ts';
import { OBJECT_SPECS } from '../src/data/specs.ts';
import type { ObjectId } from '../src/bike/object-ids.ts';
import type { ScrollTimelinePlan } from '../src/animation/timeline.ts';
import { SCROLL_PLANS, holdShare } from './scroll-plan.ts';
import {
  DESKTOP_FRAME,
  READY_TIMEOUT,
  note,
  openWorkbench,
  pixels,
  saveSheet,
  type Frame,
  type Rect,
} from './stills.ts';

/**
 * Stage 13 (session 31g), the camera of the scroll scene:
 * - the parts on the bike's left side, away from the hero view (the front brake, the primary
 *   and the belt drive), are shown from that side;
 * - a callout is up only while its part and the camera stand still, whichever way the wheel
 *   goes;
 * - in the second half of the reassembly the whole bike is in the frame, nothing of it under
 *   the parts list.
 * The geometry behind it (the callouts' dots, the camera's way round the parts, the frame in
 * four windows) is checked in src/animation/shots.test.ts and timeline.test.ts.
 * Previews in docs/previews/stage-13-*.png; the stills before this stage
 * (stage-13-before-*.png) were taken once from a build of main, so later runs keep them.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;
const NARROW_FRAME: Frame = { width: 1024, height: 768 };

/** Share of the scroll at a share of the parts' way home, 0 the first one off … 1 the last one home. */
const homeShare = (plan: ScrollTimelinePlan, at: number): number =>
  (plan.phases.homeStart + (plan.phases.homeEnd - plan.phases.homeStart) * at) / plan.duration;

/** Share of the scroll at a share of a part's step. */
const stepShare = (id: ObjectId, at: number): number => {
  const step = FULL.steps.find((each) => each.id === id);
  if (step === undefined) {
    throw new Error(`No step for ${id}`);
  }
  return (step.start + step.length * at) / FULL.duration;
};

const STILLS = [
  { name: 'brake-front', share: holdShare(FULL, 'brake-front'), frame: DESKTOP_FRAME },
  { name: 'primary-drive', share: holdShare(FULL, 'primary-drive'), frame: DESKTOP_FRAME },
  { name: 'belt-drive', share: holdShare(FULL, 'belt-drive'), frame: DESKTOP_FRAME },
  /* The tank on its way up: no callout yet. */
  { name: 'flying', share: stepShare('tank', 0.55), frame: DESKTOP_FRAME },
  { name: 'home-60', share: homeShare(FULL, 0.6), frame: DESKTOP_FRAME },
  { name: 'home-80', share: homeShare(FULL, 0.8), frame: DESKTOP_FRAME },
  { name: 'narrow-80', share: homeShare(FULL, 0.8), frame: NARROW_FRAME },
] as const;

const html = (page: Page) => page.locator('html');

const nextFrames = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );

async function openStill(page: Page, share: number, quality: 'high' | 'low'): Promise<void> {
  await page.goto(`/?quality=${quality}&scrollAt=${String(share)}`);
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await nextFrames(page);
}

test('the left side of the bike, callouts at rest and the reassembly in the frame, before | after', async ({
  page,
}) => {
  test.setTimeout(150_000);
  for (const { name, share, frame } of STILLS) {
    await page.setViewportSize(frame);
    await openStill(page, share, 'high');
    await page.screenshot({ path: `${PREVIEWS}/stage-13-${name}.png` });
  }
  await openWorkbench(
    page,
    Object.fromEntries(
      STILLS.flatMap(({ name }) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-13-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-13-${name}.png`],
      ]),
    ),
  );
  await saveSheet(
    page,
    STILLS.map(({ name, frame }) => ({
      sources: [`before-${name}.png`, `after-${name}.png`],
      frame,
    })),
    `${PREVIEWS}/stage-13-sheet.png`,
  );
});

/** A callout in a frame of the live page. */
interface Seen {
  title: string;
  opacity: number;
  /** The dot of its leader line, CSS pixels: the part as the camera sees it. */
  x: number;
  y: number;
}

/** Records the callouts on screen, frame by frame, from now on. */
async function watchCallouts(page: Page): Promise<() => Promise<Seen[][]>> {
  await page.evaluate(() => {
    const frames: Seen[][] = [];
    Object.assign(window, { calloutFrames: frames });
    const blocks = [...document.querySelectorAll<HTMLElement>('.callout')];
    const leaders = [...document.querySelectorAll<SVGGElement>('.callouts__leader')];
    const read = (): void => {
      const seen: Seen[] = [];
      for (const [i, block] of blocks.entries()) {
        const dot = leaders[i]?.querySelector('circle');
        if (block.style.visibility === 'visible' && dot !== null && dot !== undefined) {
          seen.push({
            title: block.querySelector('.callout__title')?.textContent ?? '',
            opacity: Number(block.style.opacity),
            x: Number(dot.getAttribute('cx')),
            y: Number(dot.getAttribute('cy')),
          });
        }
      }
      frames.push(seen);
      requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  });
  return () =>
    page.evaluate(() => {
      const { calloutFrames } = window as unknown as { calloutFrames: Seen[][] };
      return calloutFrames.splice(0);
    });
}

test('by the wheel, either way: a callout comes up at rest, also on the left side of the bike', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=low&intro=skip');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  await page.mouse.wheel(0, 100);
  const list = page.getByRole('navigation', { name: 'Parts of the bike' });
  await expect(list).toBeVisible({ timeout: 10_000 });

  const report: string[] = [];
  for (const route of [
    ['fender-front', 'brake-front', 'brake-rear'],
    ['oil-tank', 'primary-drive', 'belt-drive'],
  ] as const) {
    const [first, ...rest] = route;
    await list.getByRole('button', { name: new RegExp(`${OBJECT_SPECS[first].title}$`) }).click();
    await expect(html(page)).toHaveAttribute('data-part', first, { timeout: 15_000 });
    await page.waitForTimeout(2500);
    const seen = await watchCallouts(page);
    const back = [...route].reverse().slice(1);
    for (const [deltaY, ids] of [
      [100, rest],
      [-100, back],
    ] as const) {
      for (const id of ids) {
        await seen();
        await page.mouse.wheel(0, deltaY);
        await expect(html(page)).toHaveAttribute('data-part', id, { timeout: 8000 });
        /* The second half of a flight round the bike (4.2 s) and the label. */
        await page.waitForTimeout(3600);
        const { title } = OBJECT_SPECS[id];
        const frames = await seen();
        const own = frames.flatMap((each) => each.filter((callout) => callout.title === title));
        const last = own.at(-1);
        const where = `${id}, wheel ${deltaY > 0 ? 'down' : 'up'}`;
        /* It ends fully up, alone, its part in the free part of the frame. */
        expect(
          frames.at(-1)?.map((callout) => callout.title),
          where,
        ).toEqual([title]);
        expect(last?.opacity, where).toBe(1);
        expect(last?.x, where).toBeGreaterThan(0);
        expect(last?.x, where).toBeLessThan(DESKTOP_FRAME.width - 300);
        if (deltaY > 0) {
          /* From its first frame on the part has not moved on screen: it and the camera had landed. */
          const drift = Math.max(
            ...own.map(({ x, y }) => Math.hypot(x - (last?.x ?? 0), y - (last?.y ?? 0))),
          );
          report.push(`${where}: ${String(own.length)} frames, drift ${drift.toFixed(2)} px`);
          expect(own.length, where).toBeGreaterThan(5);
          expect(drift, where).toBeLessThan(1.5);
        }
      }
    }
  }
  await note('callouts by the wheel', report.join('\n'));
});

/** The green of the darkest pixel of a rect of the bench's shot, 0–255. */
async function darkest(bench: Page, shot: string, rect: Rect): Promise<number> {
  const bytes = await pixels(bench, shot, rect);
  return bytes.reduce((least, value, k) => (k % 4 === 1 ? Math.min(least, value) : least), 255);
}

/** The box of the parts list, whole pixels; hides the page's text, so that only the scene is shot. */
async function listBox(page: Page): Promise<Rect> {
  const [x = 0, y = 0, width = 1, height = 1] = await page.evaluate(() => {
    const box = document.querySelector('.parts__list')?.getBoundingClientRect() ?? new DOMRect();
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('#ui { opacity: 0 }');
    document.adoptedStyleSheets = [sheet];
    return [box.x, box.y, box.width, box.height].map(Math.round);
  });
  await nextFrames(page);
  return [x, y, width, height];
}

for (const [name, frame, variant] of [
  ['1440×900', DESKTOP_FRAME, 'full'],
  ['the narrowest window', NARROW_FRAME, 'full'],
  ['reduced motion, the narrowest window', NARROW_FRAME, 'reduced'],
] as const) {
  test(`${name}: no part of the bike under the list or over the top edge as it goes together`, async ({
    browser,
  }) => {
    test.skip(!LIGHT_STUDIO_CONFIG.enabled, 'tells the bike from the light studio by its tone');
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: frame,
      reducedMotion: variant === 'reduced' ? 'reduce' : 'no-preference',
    });
    const bench = await context.newPage();
    const path = test.info().outputPath('scene.png');
    await openWorkbench(bench, { 'scene.png': path });
    const page = await context.newPage();
    const report: string[] = [];
    for (const at of [0.5, 0.65, 0.8, 0.9, 1]) {
      await openStill(page, homeShare(SCROLL_PLANS[variant], at), 'low');
      const box = await listBox(page);
      await page.screenshot({ path });
      const shot = `/__fixtures__/scene.png?at=${String(at)}`;
      const list = await darkest(bench, shot, box);
      const top = await darkest(bench, shot, [0, 0, frame.width, 12]);
      report.push(`${String(at)}: list ${String(list)}, top ${String(top)}`);
      expect(list, `the list at ${String(at)}`).toBeGreaterThan(110);
      expect(top, `the top edge at ${String(at)}`).toBeGreaterThan(110);
    }
    await note('darkest pixel of the scene, 0–255', report.join('\n'));
    await context.close();
  });
}
