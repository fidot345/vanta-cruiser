import { expect, test, type Page } from '@playwright/test';
import { DRIVE_OUT_CONFIG } from '../src/config/drive-out.ts';
import { INTRO_CONFIG } from '../src/config/intro.ts';
import { DISASSEMBLY_CONFIG } from '../src/config/disassembly.ts';
import { LIGHT_STUDIO_CONFIG } from '../src/config/studio.ts';
import { OBJECT_SPECS } from '../src/data/specs.ts';
import type { ObjectId } from '../src/bike/object-ids.ts';
import { wheelOn } from './scroll-moves.ts';
import { SCROLL_PLANS, holdShare } from './scroll-plan.ts';
import {
  DESKTOP_FRAME,
  HERO_FRAME,
  READY_TIMEOUT,
  note,
  openWorkbench,
  saveSheet,
} from './stills.ts';

/**
 * Stage 5b, polish of the scroll scene:
 * - the callouts and the parts list are drawn crisp: on whole device pixels, without
 *   will-change, also after they move (DPR 1 and 2);
 * - the camera flies to each part as it comes off, the background slightly out of focus
 *   (previews of every close-up; the framing itself is checked in src/animation/shots.test.ts);
 * - at the end of the scroll the bike, whole again after the headlight flash, rides off out
 *   of the frame and the drive-in of stage 4 plays again; the page is back at the hero.
 * Previews in docs/previews/stage-5b-*.png. The text before | after is drawn from crops kept
 * there (stage-5b-text-*.png: the end of stage 5 and of 5b, taken once the callout had moved
 * into place after a jump from the parts list), so later stages do not rewrite them.
 */

/** Drive-in and loading, ms, with room for slow frames. */
const READY_AFTER_INTRO = READY_TIMEOUT + 13_000;
const FULL = SCROLL_PLANS.full;

const html = (page: Page) => page.locator('html');
const phase = (page: Page) => html(page).getAttribute('data-phase');
const part = (page: Page) => html(page).getAttribute('data-part');
const nextFrames = (page: Page) =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

async function openStill(page: Page, query: string): Promise<void> {
  await page.goto(`/?quality=high&${query}`);
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await nextFrames(page);
}

/** Scrolls into the disassembly until the parts list takes clicks. */
async function openList(page: Page): Promise<void> {
  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  for (let i = 0; i < 40; i += 1) {
    const ready = await page.evaluate(() => {
      const list = document.querySelector('.parts');
      return list !== null && list.closest('[inert]') === null;
    });
    if (ready) {
      return;
    }
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(150);
  }
  throw new Error('The parts list did not come up');
}

test('callouts and the parts list stay on whole device pixels as they move, at DPR 1 and 2', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  for (const dpr of [1, 2]) {
    const context = await browser.newContext({ viewport: DESKTOP_FRAME, deviceScaleFactor: dpr });
    const page = await context.newPage();
    await page.goto('/?quality=low');
    await expect(html(page)).toHaveAttribute('data-state', 'ready', {
      timeout: READY_AFTER_INTRO,
    });
    await openList(page);
    const list = page.getByRole('navigation', { name: 'Parts of the bike' });
    for (const id of ['tank', 'headlight', 'rear-shock'] as const) {
      const title = OBJECT_SPECS[id].title;
      await list.getByRole('button', { name: new RegExp(`${title}$`) }).click();
      await expect.poll(() => part(page), { timeout: 8000 }).toBe(id);
      /* The jump and the camera move end; the callout has moved into place. */
      await page.waitForTimeout(2500);
      const probe = await page.evaluate(() => {
        const ratio = window.devicePixelRatio;
        const offGrid = (value: number): number =>
          Math.abs(value * ratio - Math.round(value * ratio));
        const shown = [...document.querySelectorAll<HTMLElement>('.callout')].filter(
          (element) => element.style.visibility === 'visible',
        );
        const leaders = [...document.querySelectorAll<SVGGElement>('.callouts__leader')].filter(
          (element) => element.style.visibility === 'visible',
        );
        const callout = shown[0];
        const line = leaders[0]?.querySelector('polyline');
        if (callout === undefined || line === null || line === undefined) {
          return null;
        }
        const box = /^translate\(([-\d.]+)px, ([-\d.]+)px\)$/.exec(callout.style.transform);
        const points = (line.getAttribute('points') ?? '')
          .split(' ')
          .map((point) => point.split(',').map(Number));
        const width = Number.parseFloat(getComputedStyle(line).strokeWidth);
        const elbow = points[1] ?? [];
        const end = points[2] ?? [];
        const rect = callout.getBoundingClientRect();
        return {
          shown: shown.length,
          willChange: getComputedStyle(callout).willChange,
          transform: callout.style.transform,
          box: box === null ? 1 : Math.max(offGrid(Number(box[1])), offGrid(Number(box[2]))),
          rect: Math.max(offGrid(rect.left), offGrid(rect.top)),
          leg: Math.max(
            offGrid((elbow[1] ?? 0.5) - width / 2),
            offGrid(elbow[0] ?? 0.5),
            offGrid(end[0] ?? 0.5),
          ),
          list: getComputedStyle(document.querySelector('.parts') ?? callout).transform,
          hint: getComputedStyle(document.querySelector('.orbit-hint') ?? callout).transform,
        };
      });
      const where = `${id} at DPR ${String(dpr)}`;
      expect(probe, where).not.toBeNull();
      await note(`callout ${where}`, JSON.stringify(probe));
      expect(probe?.shown, where).toBe(1);
      expect(probe?.willChange, where).toBe('auto');
      expect(probe?.box, where).toBeLessThan(1e-3);
      expect(probe?.rect, where).toBeLessThan(1e-3);
      expect(probe?.leg, where).toBeLessThan(1e-3);
      expect(probe?.list, where).toBe('none');
      expect(probe?.hint, where).toBe('none');
    }
    await context.close();
  }
});

/** Times and page state at each change of data-state, recorded in the page. */
interface Mark {
  at: number;
  scrollY: number;
  scroll: string;
  /** The studio the text is in: dark for the drive-in, light after it (src/ui/studio-text.ts). */
  studio: string | null;
}

async function recordStates(page: Page): Promise<void> {
  await page.evaluate(() => {
    const marks: Record<string, Mark> = {};
    Object.assign(window, { stateMarks: marks });
    const root = document.documentElement;
    new MutationObserver(() => {
      const state = root.dataset.state;
      if (state !== undefined && !(state in marks)) {
        marks[state] = {
          at: performance.now(),
          scrollY: window.scrollY,
          scroll: root.dataset.scroll ?? '',
          studio: root.dataset.studio ?? null,
        };
      }
    }).observe(root, { attributes: true, attributeFilter: ['data-state'] });
  });
}

const readMarks = (page: Page): Promise<Record<string, Mark>> =>
  page.evaluate(() => (window as unknown as { stateMarks: Record<string, Mark> }).stateMarks);

/**
 * Scrolls to the end of the scroll scene: once the bike is whole the chain starts. The final
 * screen holds the scroll until it has been up long enough (src/animation/final-guard.ts),
 * so the wheel goes on until the ride-off has started.
 */
async function scrollToEnd(page: Page): Promise<void> {
  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  const started = Date.now();
  while (
    (await html(page).getAttribute('data-state')) !== 'outro' &&
    Date.now() - started < 90_000
  ) {
    await wheelOn(page, 1500);
  }
  expect(await phase(page)).toBe('assembled');
}

for (const reduced of [false, true]) {
  const name = reduced ? 'reduced motion: ' : '';
  const driveOut = reduced ? DRIVE_OUT_CONFIG.reduced : DRIVE_OUT_CONFIG.full;
  const driveIn = reduced ? INTRO_CONFIG.reduced : INTRO_CONFIG.full;

  test(`${name}after the reassembly the bike rides off, drives in again and the page is at the hero`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: DESKTOP_FRAME,
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    const page = await context.newPage();
    await page.goto('/?quality=low');
    await expect(html(page)).toHaveAttribute('data-state', 'ready', {
      timeout: READY_AFTER_INTRO,
    });
    await recordStates(page);
    await scrollToEnd(page);

    /* The flash is over before the ride-off: the phase is past the end of the reassembly. */
    await expect.poll(async () => 'outro' in (await readMarks(page))).toBe(true);
    await expect(html(page)).toHaveAttribute('data-scroll', 'locked');
    const bottom = await page.evaluate(() => window.scrollY);
    expect(bottom).toBeGreaterThan(DESKTOP_FRAME.height);
    await page.keyboard.press('Home');
    await page.mouse.wheel(0, -2000);
    await nextFrames(page);
    if ((await html(page).getAttribute('data-state')) === 'outro') {
      expect(await page.evaluate(() => window.scrollY)).toBe(bottom);
    }
    await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });

    const marks = await readMarks(page);
    await note(`${name}chain`, JSON.stringify(marks));
    const outro = marks.outro;
    const intro = marks.intro;
    const ready = marks.ready;
    expect(outro?.scroll).toBe('locked');
    expect(intro?.scrollY).toBe(0);
    expect(intro?.scroll).toBe('locked');
    expect(ready?.scroll).toBe('free');
    /* The bike drives in in the dark again, and the studio turns light again after it. */
    if (LIGHT_STUDIO_CONFIG.enabled) {
      expect(outro?.studio).toBe('light');
      expect(intro?.studio).toBe('dark');
      expect(ready?.studio).toBe('dark');
      await expect(html(page)).toHaveAttribute('data-studio', 'light');
    }
    /* Each part runs at least its length (a slow frame advances it by at most 50 ms). */
    expect((intro?.at ?? 0) - (outro?.at ?? 0)).toBeGreaterThanOrEqual(
      driveOut.duration * 1000 - 50,
    );
    expect((ready?.at ?? 0) - (intro?.at ?? 0)).toBeGreaterThanOrEqual(
      driveIn.duration * 1000 - 50,
    );

    await expect.poll(() => phase(page)).toBe('hero');
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(page.getByRole('heading', { name: 'Vanta Cruiser' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Parts of the bike' })).toBeHidden();
    await expect(page.locator('.callout').filter({ visible: true })).toHaveCount(0);

    /* The scroll takes the bike apart again. */
    await page.mouse.wheel(0, 700);
    await expect.poll(() => phase(page)).toBe('disassembly');
    await context.close();
  });
}

/** Mean contrast of the glyph edges in a crop: higher is crisper. */
async function edgeContrast(page: Page, src: string): Promise<number> {
  return page.evaluate(async (src) => {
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
    const { width, height } = canvas;
    const data = context.getImageData(0, 0, width, height).data;
    const luma = (i: number, j: number): number => {
      const k = (j * width + i) * 4;
      return 0.2126 * (data[k] ?? 0) + 0.7152 * (data[k + 1] ?? 0) + 0.0722 * (data[k + 2] ?? 0);
    };
    let sum = 0;
    let count = 0;
    for (let j = 0; j < height - 1; j += 1) {
      for (let i = 0; i < width - 1; i += 1) {
        const value = luma(i, j);
        const gradient = Math.abs(luma(i + 1, j) - value) + Math.abs(luma(i, j + 1) - value);
        if (gradient > 8) {
          sum += gradient;
          count += 1;
        }
      }
    }
    return count === 0 ? 0 : sum / count;
  }, src);
}

test('before | after of the callout text at DPR 1 and 2', async ({ page }) => {
  const names = ['fuel-tank', 'headlight'] as const;
  const fixtures: Record<string, string> = {};
  for (const when of ['before', 'after']) {
    for (const name of names) {
      for (const dpr of [1, 2]) {
        fixtures[`${when}-${name}-${String(dpr)}.png`] =
          `docs/previews/stage-5b-text-${when}-${name}-dpr${String(dpr)}.png`;
      }
    }
  }
  await openWorkbench(page, fixtures);
  const lines: string[] = [];
  for (const name of names) {
    for (const dpr of [1, 2]) {
      const before = await edgeContrast(page, `/__fixtures__/before-${name}-${String(dpr)}.png`);
      const after = await edgeContrast(page, `/__fixtures__/after-${name}-${String(dpr)}.png`);
      lines.push(`${name} DPR ${String(dpr)}: ${before.toFixed(1)} → ${after.toFixed(1)}`);
      expect(after, `${name} DPR ${String(dpr)}`).toBeGreaterThan(before);
    }
  }
  await note('edge contrast of the callout text, before → after', lines.join('\n'));

  /* Pixels enlarged without smoothing: DPR 1 crops twice, DPR 2 crops as they are. */
  const size = await page.evaluate(async (names) => {
    document.body.replaceChildren();
    const load = async (src: string): Promise<HTMLImageElement> => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image;
    };
    const gap = 8;
    const rows: HTMLImageElement[][] = [];
    for (const dpr of [1, 2]) {
      for (const name of names) {
        rows.push([
          await load(`/__fixtures__/before-${name}-${String(dpr)}.png`),
          await load(`/__fixtures__/after-${name}-${String(dpr)}.png`),
        ]);
      }
    }
    const scaleOf = (index: number): number => (index < names.length ? 2 : 1);
    const width = Math.max(
      ...rows.map(
        (row, index) => row.reduce((sum, image) => sum + image.width, 0) * scaleOf(index),
      ),
    );
    const heights = rows.map(
      (row, index) => Math.max(...row.map((image) => image.height)) * scaleOf(index),
    );
    const canvas = document.createElement('canvas');
    canvas.width = width + gap;
    canvas.height = heights.reduce((sum, height) => sum + height + gap, -gap);
    const context = canvas.getContext('2d');
    if (context === null) {
      throw new Error('2d canvas unavailable');
    }
    context.imageSmoothingEnabled = false;
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    let top = 0;
    for (const [index, row] of rows.entries()) {
      const scale = scaleOf(index);
      let left = 0;
      for (const image of row) {
        context.drawImage(image, left, top, image.width * scale, image.height * scale);
        left += image.width * scale + gap;
      }
      top += (heights[index] ?? 0) + gap;
    }
    document.body.appendChild(canvas);
    return { width: canvas.width, height: canvas.height };
  }, names);
  await page.setViewportSize(size);
  await page.locator('canvas').screenshot({ path: 'docs/previews/stage-5b-text.png' });
});

/** The parts with a close-up, in the order they come off, then the frame and the engine. */
const CLOSE_UPS: readonly ObjectId[] = [
  ...FULL.steps.map((step) => step.id).filter((id) => id in DISASSEMBLY_CONFIG.full.shots.keys),
  'frame',
  'starter',
];
/** Full-size stills kept in docs/previews. */
const KEPT: readonly ObjectId[] = ['wheel-front', 'tank', 'headlight', 'fork', 'rear-shock'];

test('previews: the camera at each part, its callout beside it, the background soft', async ({
  page,
}) => {
  test.setTimeout(600_000);
  await page.setViewportSize(HERO_FRAME);
  const paths: Record<string, string> = {};
  for (const id of CLOSE_UPS) {
    await openStill(page, `scrollAt=${String(holdShare(FULL, id))}`);
    await expect.poll(() => part(page)).toBe(id);
    const path = KEPT.includes(id)
      ? `docs/previews/stage-5b-${id}.png`
      : test.info().outputPath(`${id}.png`);
    await page.screenshot({ path });
    paths[`${id}.png`] = path;
  }
  await openWorkbench(page, paths);
  const sources = CLOSE_UPS.map((id) => `${id}.png`);
  const columns = 4;
  for (let sheet = 0; sheet * 12 < sources.length; sheet += 1) {
    const chunk = sources.slice(sheet * 12, sheet * 12 + 12);
    const rows = [];
    for (let i = 0; i < chunk.length; i += columns) {
      rows.push({ sources: chunk.slice(i, i + columns), frame: HERO_FRAME });
    }
    await saveSheet(page, rows, `docs/previews/stage-5b-close-ups-${String(sheet + 1)}.png`);
    await page.setViewportSize(HERO_FRAME);
  }
});

/** Stills of the ride-off, s; two of them are kept in docs/previews. */
const RIDE_OFF = [0, 0.9, 1.5, 1.9, 2.2, 2.6] as const;
const RIDE_OFF_KEPT: readonly number[] = [1.5, 2.2];

test('previews: the ride-off after the reassembly', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize(HERO_FRAME);
  const paths: Record<string, string> = {};
  for (const at of RIDE_OFF) {
    await openStill(page, `driveOutAt=${String(at)}`);
    await expect(html(page)).toHaveAttribute('data-phase', 'assembled');
    const name = `ride-off-${at.toFixed(1)}`;
    const path = RIDE_OFF_KEPT.includes(at)
      ? `docs/previews/stage-5b-${name}.png`
      : test.info().outputPath(`${name}.png`);
    await page.screenshot({ path });
    paths[`${name}.png`] = path;
  }
  await openWorkbench(page, paths);
  const sources = Object.keys(paths);
  await saveSheet(
    page,
    [
      { sources: sources.slice(0, 3), frame: HERO_FRAME },
      { sources: sources.slice(3), frame: HERO_FRAME },
    ],
    'docs/previews/stage-5b-ride-off.png',
  );
});
