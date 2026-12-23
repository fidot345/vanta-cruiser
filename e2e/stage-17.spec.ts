import { expect, test, type Page } from '@playwright/test';
import { DISASSEMBLY_LAYERS } from '../src/config/disassembly.ts';
import { SCROLL_CONFIG } from '../src/config/scroll.ts';
import { toExploded, toLastPart } from './scroll-moves.ts';
import { SCROLL_PLANS, explodedShare } from './scroll-plan.ts';
import { DESKTOP_FRAME, READY_TIMEOUT } from './stills.ts';

/**
 * Stage 17, the parts going home at a calm pace: however hard the wheel is turned, a touchpad
 * or a touch screen swiped, the bike goes together no faster than it comes apart, and a turn
 * the other way is answered at once. The whole reassembly is timed in stage-8.spec.ts.
 */

/** Most parts home within a second: in a layer they follow one another 0.65 s apart. */
const PARTS_A_SECOND = 3;
/** A step of the disassembly in a queue of them, s: no part goes home faster than that. */
const STEP_SECONDS = SCROLL_CONFIG.pace.stepSeconds * (1 - SCROLL_CONFIG.pace.easeShare);
const PARTS = SCROLL_PLANS.full.steps.length;
/** Parts of the largest layer: they go home nearly together. */
const LAYER = Math.max(...DISASSEMBLY_LAYERS.map(({ objects }) => objects.length));

const html = (page: Page) => page.locator('html');
const phase = (page: Page) => html(page).getAttribute('data-phase');
const scrollShare = (page: Page) =>
  page.evaluate(() => window.scrollY / (document.documentElement.scrollHeight - innerHeight));

async function open(page: Page): Promise<void> {
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=low&intro=skip');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
}

/** Parts off the bike, as the counter of the list shows them. */
const partsOff = async (page: Page): Promise<number> =>
  Number.parseInt((await page.locator('.parts__counter').textContent()) ?? '', 10);

/** Records from now on when the counter of the parts changes. */
async function watchParts(page: Page): Promise<() => Promise<{ at: number; off: number }[]>> {
  await page.evaluate(() => {
    const seen: { at: number; off: number }[] = [];
    Object.assign(window, { partsSeen: seen });
    const read = (now: number): void => {
      const text = document.querySelector('.parts__counter')?.textContent ?? '';
      const off = Number.parseInt(text, 10);
      if (seen.at(-1)?.off !== off) {
        seen.push({ at: now / 1000, off });
      }
      requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  });
  return () =>
    page.evaluate(() =>
      (window as unknown as { partsSeen: { at: number; off: number }[] }).partsSeen.slice(),
    );
}

/** Most parts the reassembly may have brought home in so many seconds, a layer ahead at most. */
const homeAfter = (seconds: number): number =>
  (seconds * PARTS) / SCROLL_CONFIG.reassembly.partsSeconds + LAYER;

/** The most parts that came home within any second of a record. */
function busiestSecond(seen: readonly { at: number; off: number }[]): number {
  let most = 0;
  for (const [i, from] of seen.entries()) {
    for (const to of seen.slice(i + 1)) {
      if (to.at - from.at <= 1) {
        most = Math.max(most, from.off - to.off);
      }
    }
  }
  return most;
}

test('the wheel turned without a stop does not hurry the reassembly, a notch back turns it', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await open(page);
  await toExploded(page);
  const seen = await watchParts(page);

  const started = Date.now();
  while (Date.now() - started < 10_000) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(50);
  }
  expect(await phase(page)).toBe('reassembly');
  const off = await partsOff(page);
  expect(off).toBeLessThan(PARTS);
  expect(PARTS - off).toBeLessThanOrEqual(homeAfter((Date.now() - started) / 1000));
  expect(busiestSecond(await seen())).toBeLessThanOrEqual(PARTS_A_SECOND);

  /* The other way: the parts go back out from where they are, to the exploded view. */
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(1500);
  expect(await partsOff(page)).toBeGreaterThanOrEqual(off);
  await expect.poll(() => phase(page), { timeout: 45_000 }).toBe('exploded');
  expect(await partsOff(page)).toBe(PARTS);
  await expect(html(page)).toHaveAttribute('data-orbit', 'on');
  await page.waitForTimeout(500);
  expect(await scrollShare(page)).toBeCloseTo(explodedShare(SCROLL_PLANS.full), 3);
});

test('a hard swipe up puts the parts back one at a time, and a notch down takes them off again', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await open(page);
  await toExploded(page);
  const seen = await watchParts(page);

  /* A touchpad with its momentum: far more of it than there are parts. */
  for (let i = 0; i < 45; i += 1) {
    await page.mouse.wheel(0, -Math.max(2, Math.round(160 * Math.exp(-i / 14))));
    await page.waitForTimeout(12);
  }
  await expect.poll(() => partsOff(page), { timeout: 30_000 }).toBeLessThanOrEqual(PARTS - 5);
  const record = (await seen()).filter(({ off }) => off < PARTS);
  for (const [i, { at }] of record.entries()) {
    const before = record[i - 1];
    if (before !== undefined) {
      expect(before.off - (record[i]?.off ?? 0)).toBe(1);
      /* The engine's steps are a little shorter than the rest (0.2 against 0.229 screen). */
      expect(at - before.at).toBeGreaterThan(STEP_SECONDS * 0.8);
    }
  }

  await page.mouse.wheel(0, 100);
  const low = await partsOff(page);
  await page.waitForTimeout(3500);
  expect(await partsOff(page)).toBeGreaterThanOrEqual(low);
  const rest = await partsOff(page);
  await page.waitForTimeout(2000);
  expect(await partsOff(page)).toBe(rest);
  expect(await phase(page)).toBe('disassembly');
});

test('a fling of the wheel and swipes of a finger stop on the exploded view, then start the reassembly', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await open(page);
  await toLastPart(page);
  const seen = await watchParts(page);
  await page.mouse.wheel(0, 60_000);
  await expect(html(page)).toHaveAttribute('data-orbit', 'on', { timeout: 15_000 });
  await page.waitForTimeout(4500);
  expect(await phase(page)).toBe('exploded');
  expect(await scrollShare(page)).toBeCloseTo(explodedShare(SCROLL_PLANS.full), 3);

  /* A laptop with a touch screen: the browser scrolls the page itself, with momentum. */
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const swipe = async (dy: number): Promise<void> => {
    const from = { x: 500, y: dy > 0 ? 750 : 150 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 6; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: from.x, y: from.y - (dy * i) / 6 }],
      });
      await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(100);
  };
  const started = Date.now();
  for (let i = 0; i < 8; i += 1) {
    await swipe(600);
  }
  await expect.poll(() => phase(page), { timeout: 5000 }).toBe('reassembly');
  await page.waitForTimeout(6000);
  expect(await phase(page)).toBe('reassembly');
  const home = PARTS - (await partsOff(page));
  expect(home).toBeGreaterThan(0);
  expect(home).toBeLessThanOrEqual(homeAfter((Date.now() - started) / 1000));
  expect(busiestSecond(await seen())).toBeLessThanOrEqual(PARTS_A_SECOND);

  await swipe(-600);
  await expect.poll(() => phase(page), { timeout: 45_000 }).toBe('exploded');
  expect(await partsOff(page)).toBe(PARTS);
});

test('reduced motion: the scene still shows the scroll as it is, pixel for pixel', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: DESKTOP_FRAME,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await open(page);
  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  const { duration, phases } = SCROLL_PLANS.reduced;
  const start = Math.round(phases.reassemblyStart * DESKTOP_FRAME.height);
  await page.mouse.wheel(0, start);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(start);
  for (let i = 0; i < 5; i += 1) {
    await page.mouse.wheel(0, 100);
  }
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(start + 500);
  expect(await phase(page)).toBe('reassembly');
  /* Nothing goes on by itself. */
  await page.waitForTimeout(1500);
  expect(await scrollShare(page)).toBeCloseTo((start + 500) / (duration * DESKTOP_FRAME.height), 3);
  expect(await phase(page)).toBe('reassembly');
  await context.close();
});
