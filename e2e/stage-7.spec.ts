import { expect, test, type Page } from '@playwright/test';
import { DEVICE_CONFIG } from '../src/config/device.ts';
import { DISASSEMBLY_CONFIG } from '../src/config/disassembly.ts';
import { QUALITY_MEMORY_CONFIG } from '../src/config/quality.ts';
import { COPY } from '../src/data/copy.ts';
import { toExploded } from './scroll-moves.ts';
import { finalShare, SCROLL_PLANS } from './scroll-plan.ts';
import {
  DESKTOP_FRAME,
  READY_TIMEOUT,
  luma,
  meanColour,
  note,
  openWorkbench,
  pixels,
  rgbText,
  type Rect,
} from './stills.ts';

/**
 * Stage 7, the fixes after the code review (docs/review.md): the final screen cannot be
 * skipped, a lost WebGL context gets its studio reflections back, a failed load says so, a
 * narrow desktop window starts the scene once made wider, phones do not download the scene,
 * and a machine that stays slow steps its quality down and remembers it for a week.
 */

/** Drive-in and loading, ms, with room for slow frames. */
const READY_AFTER_INTRO = READY_TIMEOUT + 13_000;
/** Chunks of the scene, imported only on a desktop (src/main.ts). */
const SCENE_CHUNK = /\/assets\/(boot|three|postfx|motion)-[\w-]+\.js$/;

const html = (page: Page) => page.locator('html');
const phase = (page: Page) => html(page).getAttribute('data-phase');
const finalScreen = (page: Page) => page.locator('.final');
const nextFrames = (page: Page, count = 2) =>
  page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        let left = frames;
        const tick = (): void => {
          left -= 1;
          if (left <= 0) {
            resolve();
          } else {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      }),
    count,
  );

/** Every state the page passes through, from before its first script. */
async function recordStates(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { pageStates: seen });
    new MutationObserver(() => {
      const state = document.documentElement.dataset.state ?? '';
      if (seen.at(-1) !== state) {
        seen.push(state);
      }
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-state'] });
  });
  return () =>
    page.evaluate(() => (window as unknown as { pageStates: string[] }).pageStates.slice());
}

/** Script files the page requests, by path. */
function watchScripts(page: Page): string[] {
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') {
      scripts.push(new URL(request.url()).pathname);
    }
  });
  return scripts;
}

/** A fling on the exploded view starts the reassembly, which takes its half a minute to the whole bike. */
async function toWholeBike(page: Page): Promise<void> {
  await toExploded(page);
  await page.mouse.wheel(0, 60_000);
  await expect.poll(() => phase(page), { timeout: 100_000 }).toBe('final');
  await page.waitForTimeout(500);
}

test.describe('the final screen cannot be skipped', () => {
  for (const [name, approach, skip] of [
    [
      'the End key from the hero',
      () => Promise.resolve(),
      (page: Page) => page.keyboard.press('End'),
    ],
    [
      'a fling of the wheel from the whole bike',
      toWholeBike,
      (page: Page) => page.mouse.wheel(0, 60_000),
    ],
  ] as const) {
    test(`${name} lands on the final screen, not on the ride-off`, async ({ page }) => {
      test.setTimeout(240_000);
      const states = await recordStates(page);
      await page.setViewportSize(DESKTOP_FRAME);
      await page.goto('/?quality=low');
      await expect(html(page)).toHaveAttribute('data-state', 'ready', {
        timeout: READY_AFTER_INTRO,
      });
      await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
      await approach(page);
      await skip(page);

      /* Past the end, the scroll glides back: the contacts show and take clicks. */
      await expect(page.getByRole('heading', { name: COPY.final.title })).toBeVisible({
        timeout: 10_000,
      });
      await expect
        .poll(() => finalScreen(page).evaluate((element) => (element as HTMLElement).inert), {
          timeout: 10_000,
        })
        .toBe(false);
      expect(await phase(page)).toBe('final');
      await expect(
        page.locator('.final').getByRole('link', { name: COPY.final.upwork.label }),
      ).toBeVisible();
      expect(await states()).not.toContain('outro');
      await expect(html(page)).toHaveAttribute('data-state', 'ready');

      /*
       * The scene glides on through the show to the end of the scroll (src/core/scroll.ts),
       * then the scroll glides back to the final screen: once it stands there and has been up
       * long enough, the same move goes on to the ride-off.
       */
      const hold = finalShare(SCROLL_PLANS.full);
      await expect
        .poll(
          () =>
            page.evaluate(
              () => window.scrollY / (document.documentElement.scrollHeight - window.innerHeight),
            ),
          { timeout: 20_000 },
        )
        .toBeCloseTo(hold, 2);
      await expect(html(page)).not.toHaveClass(/lenis-locked/);
      await page.waitForTimeout(DISASSEMBLY_CONFIG.finalMinShownMs + 500);
      await skip(page);
      await expect(html(page)).toHaveAttribute('data-state', 'outro', { timeout: 10_000 });
      await expect(finalScreen(page)).toBeHidden();
    });
  }
});

/**
 * The studio environment is rendered once into a texture (PMREM); a lost context takes it
 * away. After the restore the bike and the floor must reflect the studio as before: the
 * frame matches the one before the loss, up to the film grain.
 */
test('after a lost WebGL context the studio reflections come back', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=high&view=threeQuarter');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await nextFrames(page, 10);
  const before = test.info().outputPath('before.png');
  await page.screenshot({ path: before });

  await page.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('#stage canvas');
    const extension = canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (canvas === null || extension === undefined || extension === null) {
      throw new Error('WEBGL_lose_context unavailable');
    }
    const event = (name: string) =>
      new Promise((resolve) => {
        canvas.addEventListener(name, resolve, { once: true });
      });
    const lost = event('webglcontextlost');
    extension.loseContext();
    await lost;
    /* The browser allows the restore only once the lost event has been dispatched. */
    await new Promise((resolve) => setTimeout(resolve, 100));
    const restored = event('webglcontextrestored');
    extension.restoreContext();
    await restored;
  });
  /* The scene's GPU objects and programs are made again on the first frames. */
  await nextFrames(page, 30);
  await page.waitForTimeout(1500);
  const after = test.info().outputPath('after.png');
  await page.screenshot({ path: after });

  await openWorkbench(page, { 'before.png': before, 'after.png': after });
  /* The bike with its paint, chrome and copper, and the floor under it. */
  const rects: Record<string, Rect> = {
    bike: [300, 180, 840, 520],
    floor: [260, 700, 920, 160],
  };
  for (const [name, rect] of Object.entries(rects)) {
    const was = meanColour(await pixels(page, '/__fixtures__/before.png', rect));
    const now = meanColour(await pixels(page, '/__fixtures__/after.png', rect));
    await note(`${name}: before | after the restore`, `${rgbText(was)} | ${rgbText(now)}`);
    expect(Math.abs(luma(now) - luma(was)), name).toBeLessThan(1.5);
  }
  expect(errors).toEqual([]);
});

test.describe('a failed load says so instead of loading for ever', () => {
  test('the scene could not be downloaded', async ({ page }) => {
    await page.route(/\/assets\/three-[\w-]+\.js$/, (route) => route.abort());
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-state', 'error', { timeout: READY_TIMEOUT });
    await expect(page.getByText(COPY.loadError.text)).toBeVisible();
    await expect(page.locator('.loader')).toHaveCount(0);
  });

  test('the scene could not start: no WebGL context for the renderer', async ({ page }) => {
    /* The availability check gets its context; the renderer's own request fails. */
    await page.addInitScript({
      content: `{
        const getContext = HTMLCanvasElement.prototype.getContext;
        let calls = 0;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          if (type === 'webgl2' && ++calls > 1) {
            return null;
          }
          return getContext.call(this, type, ...rest);
        };
      }`,
    });
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-state', 'error', { timeout: READY_TIMEOUT });
    await expect(page.getByText(COPY.loadError.text)).toBeVisible();
    await expect(page.locator('.loader')).toHaveCount(0);
  });
});

test.describe('desktop-only notice', () => {
  test('a desktop window made wider starts the scene', async ({ page }) => {
    test.setTimeout(120_000);
    const scripts = watchScripts(page);
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-state', 'gated');
    await expect(page.getByText(COPY.narrowWindow.text)).toBeVisible();
    await expect(page.getByRole('img', { name: COPY.narrowWindow.image.alt })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(scripts.filter((path) => SCENE_CHUNK.test(path))).toEqual([]);

    await page.setViewportSize(DESKTOP_FRAME);
    await expect(html(page)).not.toHaveAttribute('data-state', 'gated');
    await expect(page.getByText(COPY.narrowWindow.text)).toBeHidden();
    await expect(html(page)).toHaveAttribute('data-state', 'ready', {
      timeout: READY_AFTER_INTRO,
    });
    await expect(page.locator('#stage canvas')).toBeVisible();
    expect(scripts.filter((path) => SCENE_CHUNK.test(path)).length).toBeGreaterThan(0);
  });

  test('a window narrowed while the scene loads pauses it behind the notice', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(DESKTOP_FRAME);
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-state', 'loading');
    await page.setViewportSize({ width: 900, height: 800 });
    await expect(page.getByText(COPY.narrowWindow.text)).toBeVisible();
    /* Longer than loading and the drive-in: paused, the drive-in does not end. */
    await page.waitForTimeout(READY_TIMEOUT / 3);
    await expect(html(page)).not.toHaveAttribute('data-state', 'ready');
    await page.setViewportSize(DESKTOP_FRAME);
    await expect(page.getByText(COPY.narrowWindow.text)).toBeHidden();
    await expect(html(page)).toHaveAttribute('data-state', 'ready', {
      timeout: READY_AFTER_INTRO,
    });
  });

  test('a phone gets the notice without downloading the scene', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const scripts = watchScripts(page);
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-state', 'gated');
    await expect(page.getByText(COPY.gate.text)).toBeVisible();
    /* The still frame of the bike, loaded (BRIEF section 1). */
    const frame = page.getByRole('img', { name: COPY.gate.image.alt });
    await expect(frame).toBeVisible();
    await expect
      .poll(() => frame.evaluate((image) => (image as HTMLImageElement).naturalWidth))
      .toBe(DEVICE_CONFIG.stillFrame.width);
    await page.waitForLoadState('networkidle');
    await note('scripts on a phone', scripts.join('\n'));
    expect(scripts).toHaveLength(1);
    expect(scripts.filter((path) => SCENE_CHUNK.test(path))).toEqual([]);
    await expect(page.locator('canvas')).toHaveCount(0);
    await context.close();
  });
});

test.describe('quality steps down on a slow machine and remembers it', () => {
  const { key, maxAgeDays } = QUALITY_MEMORY_CONFIG;

  for (const [age, tier] of [
    [1, 'medium'],
    [maxAgeDays + 1, 'high'],
  ] as const) {
    test(`a tier remembered ${String(age)} ${age === 1 ? 'day' : 'days'} ago starts the visit at ${tier}`, async ({
      page,
    }) => {
      await page.addInitScript(
        ([name, days]) => {
          localStorage.setItem(
            name,
            JSON.stringify({
              tier: 'medium',
              savedAt: new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString(),
            }),
          );
        },
        [key, age] as const,
      );
      await page.goto('/?view=threeQuarter');
      await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
      await expect(html(page)).toHaveAttribute('data-quality', tier);
    });
  }

  /*
   * CPU throttling from the drive-in on keeps the frame rate low: after the stretch of
   * ADAPTIVE_CONFIG.tierDrop the tier steps down by one and the device remembers it.
   */
  test('a frame rate that stays low steps the tier down and the next visit starts there', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(DESKTOP_FRAME);
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-state', /^(intro|ready)$/, {
      timeout: READY_TIMEOUT,
    });
    await expect(html(page)).toHaveAttribute('data-quality', 'high');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
    const throttled = Date.now();
    await expect(html(page)).toHaveAttribute('data-quality', 'medium', { timeout: 60_000 });
    const after = Date.now() - throttled;
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await note('tier step after', `${String(after)} ms of throttling`);
    expect(after).toBeGreaterThanOrEqual(9_000);

    const stored = await page.evaluate((name) => localStorage.getItem(name), key);
    const record = JSON.parse(stored ?? '{}') as { tier?: string; savedAt?: string };
    expect(record.tier).toBe('medium');
    expect(Math.abs(Date.now() - Date.parse(record.savedAt ?? ''))).toBeLessThan(5 * 60_000);

    await page.reload();
    await expect(html(page)).toHaveAttribute('data-quality', 'medium', {
      timeout: READY_TIMEOUT,
    });
    await expect(html(page)).toHaveAttribute('data-state', 'ready', {
      timeout: READY_AFTER_INTRO,
    });
    await expect(html(page)).toHaveAttribute('data-quality', 'medium');
  });
});
