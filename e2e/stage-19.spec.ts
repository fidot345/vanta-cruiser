import { chromium, expect, test, type Page } from '@playwright/test';
import { DEVICE_CONFIG } from '../src/config/device.ts';
import { COPY } from '../src/data/copy.ts';
import { finalShare, SCROLL_PLANS } from './scroll-plan.ts';
import {
  DESKTOP_FRAME,
  READY_TIMEOUT,
  luma,
  meanColour,
  note,
  openWorkbench,
  pixels,
  type Rect,
} from './stills.ts';

/**
 * Session 33, the fixes after the second code review: a scene whose WebGL context does not
 * come back says so, a browser that draws without a graphics card gets the notice instead of
 * a slide show, the final button reads under the pointer, and a window narrowed while the
 * scene's code is on its way gets its notice.
 */

/** Drive-in and loading, ms, with room for slow frames. */
const READY_AFTER_INTRO = READY_TIMEOUT + 13_000;
/** Chunks of the scene, imported only when it is going to run (src/main.ts). */
const SCENE_CHUNK = /\/assets\/(boot|three|postfx|motion)-[\w-]+\.js$/;

const html = (page: Page) => page.locator('html');

test('a lost WebGL context that stays away says so, and the notice goes if it returns', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=low&view=threeQuarter');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  const notice = page.getByText(COPY.sceneStopped.text);
  await expect(notice).toBeHidden();
  const before = test.info().outputPath('before.png');
  await page.screenshot({ path: before });

  const lostAt = Date.now();
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#stage canvas');
    const extension = canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    if (extension === undefined || extension === null) {
      throw new Error('WEBGL_lose_context unavailable');
    }
    Object.assign(window, { contextSwitch: extension });
    extension.loseContext();
  });
  await expect(notice).toBeVisible({ timeout: DEVICE_CONFIG.contextRestoreMs + 5000 });
  /* Not before its time: a context that comes back by itself needs no notice. */
  expect(Date.now() - lostAt).toBeGreaterThanOrEqual(DEVICE_CONFIG.contextRestoreMs - 100);
  await page.screenshot({ path: test.info().outputPath('notice.png') });

  await page.evaluate(() => {
    (window as unknown as { contextSwitch: WEBGL_lose_context }).contextSwitch.restoreContext();
  });
  await expect(notice).toBeHidden();
  await page.waitForTimeout(1500);
  const after = test.info().outputPath('after.png');
  await page.screenshot({ path: after });
  await openWorkbench(page, { 'before.png': before, 'after.png': after });
  const bike: Rect = [300, 180, 840, 520];
  const was = luma(meanColour(await pixels(page, '/__fixtures__/before.png', bike)));
  const now = luma(meanColour(await pixels(page, '/__fixtures__/after.png', bike)));
  await note('the bike before | after', `${was.toFixed(1)} | ${now.toFixed(1)}`);
  expect(Math.abs(now - was)).toBeLessThan(1.5);
});

test('a browser that draws without a graphics card gets the notice, not the scene', async ({
  baseURL,
}) => {
  /* A browser of its own: Chromium's software renderer, a real one. */
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ baseURL: baseURL ?? '', viewport: DESKTOP_FRAME });
    const scripts: string[] = [];
    page.on('request', (request) => scripts.push(new URL(request.url()).pathname));
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-state', 'no-webgl');
    await expect(page.getByText(COPY.webglUnavailable.text)).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(scripts.filter((path) => SCENE_CHUNK.test(path))).toEqual([]);
    await expect(page.locator('canvas')).toHaveCount(0);
  } finally {
    await browser.close();
  }
});

test('a weak graphics card still gets the scene', async ({ page }) => {
  /* 0x9246 is UNMASKED_RENDERER_WEBGL: the card's own name. */
  await page.addInitScript({
    content: `{
      const getParameter = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (name) {
        return name === 0x9246
          ? 'ANGLE (Intel, Intel(R) HD Graphics 400 (0x000022B1) Direct3D11 vs_5_0 ps_5_0, D3D11)'
          : getParameter.call(this, name);
      };
    }`,
  });
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=low&view=threeQuarter');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await expect(page.locator('#stage canvas')).toBeVisible();
});

test('the final button has light text at 4.5 : 1 or more under the pointer', async ({ page }) => {
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto(`/?quality=low&scrollAt=${String(finalShare(SCROLL_PLANS.full))}`);
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  const button = page.locator('.final').getByRole('link', { name: COPY.final.upwork.label });
  await button.hover();
  /* Longer than the 200 ms of the button's own transition. */
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('hover.png') });
  const { text, fill } = await button.evaluate((element) => {
    const style = getComputedStyle(element);
    return { text: style.color, fill: style.backgroundColor };
  });
  const luminance = (colour: string): number => {
    const parts = (colour.match(/[\d.]+/g) ?? []).map(Number);
    /* An opaque colour: three channels, no alpha. */
    expect(parts, colour).toHaveLength(3);
    const [r = 0, g = 0, b = 0] = parts.map((value) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (luminance(text) + 0.05) / (luminance(fill) + 0.05);
  await note('the button under the pointer', `${text} on ${fill}, ${ratio.toFixed(2)} : 1`);
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});

test('a window narrowed while the code of the scene is on its way gets the notice', async ({
  page,
}) => {
  test.setTimeout(120_000);
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/\/assets\/boot-[\w-]+\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.setViewportSize(DESKTOP_FRAME);
  const asked = page.waitForRequest(/\/assets\/boot-[\w-]+\.js$/);
  await page.goto('/?quality=low');
  await asked;
  await page.setViewportSize({ width: 900, height: 800 });
  /* The page has had its resize event before the code that listens for it arrives. */
  await page.waitForFunction(() => window.innerWidth === 900);
  await page.waitForTimeout(300);
  release();

  await expect(page.getByText(COPY.narrowWindow.text)).toBeVisible();
  await page.setViewportSize(DESKTOP_FRAME);
  await expect(page.getByText(COPY.narrowWindow.text)).toBeHidden();
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_AFTER_INTRO });
});
