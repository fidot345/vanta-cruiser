import { expect, test, type Page } from '@playwright/test';
import { COPY } from '../src/data/copy.ts';
import { toExploded, toLastPart } from './scroll-moves.ts';
import { SCROLL_PLANS, explodedShare } from './scroll-plan.ts';
import { DESKTOP_FRAME, READY_TIMEOUT } from './stills.ts';

/**
 * Session 35, the fixes after the audit: the loader moves while the scene holds the page and
 * says that the first launch takes longer, the exploded view takes a notch as soon as the
 * parts stand still, and the notice fits a phone held sideways.
 */

const PARTS = SCROLL_PLANS.full.steps.length;

const html = (page: Page) => page.locator('html');
const phase = (page: Page) => html(page).getAttribute('data-phase');
const scrollPx = (page: Page) => page.evaluate(() => window.scrollY);
const scrollShare = (page: Page) =>
  page.evaluate(() => window.scrollY / (document.documentElement.scrollHeight - innerHeight));
const partsOff = async (page: Page): Promise<number> =>
  Number.parseInt((await page.locator('.parts__counter').textContent()) ?? '', 10);

/** The endless CSS animations of the loader: what each moves, and what it moves by. */
const loaderMotion = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter(
        ({ effect }) => (effect as KeyframeEffect).target?.closest('.loader') instanceof Element,
      )
      .filter(({ effect }) => effect?.getComputedTiming().iterations === Infinity)
      .map(({ effect, playState }) => {
        const { target, pseudoElement } = effect as KeyframeEffect;
        const properties = (effect as KeyframeEffect)
          .getKeyframes()
          .flatMap((frame) => Object.keys(frame))
          .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key));
        return {
          of: `${target?.className ?? ''}${pseudoElement ?? ''}`,
          playState,
          by: [...new Set(properties)],
        };
      }),
  );

/** Opens the page with its loading held at the font, runs a check on the loader, lets go. */
async function withLoader(page: Page, check: () => Promise<void>): Promise<void> {
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/fonts/ArchivoVariable-latin.woff2', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/?quality=low&intro=skip', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.loader')).toBeVisible();
  await check();
  release();
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await expect(page.locator('.loader')).toHaveCount(0);
}

test('the loader says the first launch takes longer and moves without the page', async ({
  page,
}) => {
  await withLoader(page, async () => {
    await expect(page.getByText(COPY.loader.note)).toBeVisible();
    /* Transform and opacity alone: the browser moves those while the page is held. */
    expect(await loaderMotion(page)).toEqual([
      { of: 'loader__light::before', playState: 'running', by: ['transform'] },
      { of: 'loader__label', playState: 'running', by: ['opacity'] },
    ]);
  });
});

test('reduced motion: the loader keeps its note and stands still', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await withLoader(page, async () => {
    await expect(page.getByText(COPY.loader.note)).toBeVisible();
    await expect(page.locator('.loader__light')).toBeHidden();
    expect(await loaderMotion(page)).toEqual([]);
  });
  await context.close();
});

async function open(page: Page): Promise<void> {
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=low&intro=skip');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
}

/**
 * From the last part to the exploded view, with input of its own in the page, where it can be
 * timed by the frame: Playwright sees a change of the page up to a second late. The orbit turns
 * on half a second before the parts stand still, and the scene reaches the middle of the pause
 * about three seconds after that. Resolves once the input is over.
 */
async function wheelNearStandstill(page: Page, input: 'swipe' | 'notch'): Promise<void> {
  await toLastPart(page);
  const over = page.evaluate(
    (kind) =>
      new Promise<void>((resolve) => {
        const { dataset } = document.documentElement;
        const push = (deltaY: number): void => {
          window.dispatchEvent(
            new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }),
          );
        };
        let onAt = Number.POSITIVE_INFINITY;
        let held = false;
        const tick = (now: number): void => {
          if (dataset.orbit === 'on') {
            onAt = Math.min(onAt, now);
          }
          /* A touchpad with its momentum: an event a frame, from the way there to past the stop. */
          if (kind === 'swipe' && dataset.phase === 'exploded') {
            push(12);
            /* A hitch in the middle of it, on the parts standing still. */
            if (!held && now - onAt > 1000) {
              held = true;
              while (performance.now() - now < 300);
            }
          }
          if (now - onAt < (kind === 'swipe' ? 1800 : 900)) {
            requestAnimationFrame(tick);
            return;
          }
          if (kind === 'notch') {
            push(100);
          }
          resolve();
        };
        requestAnimationFrame(tick);
      }),
    input,
  );
  await page.mouse.wheel(0, 100);
  await over;
}

test('the exploded view takes a notch as soon as the parts stand still', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  await wheelNearStandstill(page, 'notch');
  await expect.poll(() => phase(page), { timeout: 1000 }).toBe('reassembly');
  await expect.poll(() => partsOff(page), { timeout: 6000 }).toBeLessThan(PARTS);
});

test('a swipe left over from the way there and turning the view do not start the reassembly', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await open(page);
  await wheelNearStandstill(page, 'swipe');
  expect(await phase(page)).toBe('exploded');

  /* Turned at once, before the scene has reached the middle of the pause. */
  const { width, height } = DESKTOP_FRAME;
  for (const [button, dx] of [
    ['left', 300],
    ['middle', -260],
  ] as const) {
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.down({ button });
    await expect(html(page)).toHaveAttribute('data-orbit', 'drag');
    await page.mouse.move(width / 2 + dx, height / 2 + 120, { steps: 20 });
    await page.mouse.up({ button });
  }
  await page.waitForTimeout(4000);
  expect(await phase(page)).toBe('exploded');
  expect(await partsOff(page)).toBe(PARTS);
  expect(await scrollShare(page)).toBeCloseTo(explodedShare(SCROLL_PLANS.full), 3);
  const rest = await scrollPx(page);
  await page.waitForTimeout(1000);
  expect(await scrollPx(page)).toBe(rest);
});

test('a notch up and one down in the pause come back to the exploded view', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  await toExploded(page);
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(700);
  await page.mouse.wheel(0, 100);
  await page.waitForTimeout(4000);
  expect(await phase(page)).toBe('exploded');
  expect(await partsOff(page)).toBe(PARTS);
  expect(await scrollShare(page)).toBeCloseTo(explodedShare(SCROLL_PLANS.full), 3);
});

test('the notice fits a phone held sideways', async ({ browser }) => {
  for (const [width, height] of [
    [740, 343],
    [844, 343],
    [640, 360],
    [932, 360],
  ] as const) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-state', 'gated');
    const size = `${String(width)}×${String(height)}`;
    for (const part of [
      page.getByRole('img', { name: COPY.gate.image.alt }),
      page.locator('.gate__title'),
      page.getByText(COPY.gate.text),
    ]) {
      await expect(part, size).toBeInViewport({ ratio: 1 });
    }
    await context.close();
  }
});
