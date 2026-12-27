import { expect, test, type Page } from '@playwright/test';
import { DEVICE_CONFIG } from '../src/config/device.ts';
import { COPY } from '../src/data/copy.ts';
import { OBJECT_SPECS } from '../src/data/specs.ts';
import { holdShare, SCROLL_PLANS } from './scroll-plan.ts';
import { DESKTOP_FRAME, READY_TIMEOUT, note } from './stills.ts';

/**
 * Stage 7b, the small points of the code review (docs/review.md, sessions 24 to 26): a new
 * motion setting starts the page again on it, a new window height keeps the scene on its
 * step, a wide window does not fetch the still frame of the desktop-only notice, a step down
 * a tier compiles no material, and the accessibility and search points (33 to 36).
 */

/** Drive-in and loading, ms, with room for slow frames. */
const READY_AFTER_INTRO = READY_TIMEOUT + 13_000;

const html = (page: Page) => page.locator('html');

async function openReady(page: Page, query = '?quality=low'): Promise<void> {
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto(`/${query}`);
  await expect(html(page)).toHaveAttribute('data-state', 'ready', {
    timeout: READY_AFTER_INTRO,
  });
}

test('a motion setting changed while the page is open starts the page again on it', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openReady(page);
  const reloaded = page.waitForEvent('load');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await reloaded;
  await expect(html(page)).toHaveAttribute('data-state', 'ready', {
    timeout: READY_AFTER_INTRO,
  });
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(
    true,
  );
});

test('a new window height keeps the scroll scene on the same part', async ({ page }) => {
  test.setTimeout(150_000);
  await openReady(page);
  /*
   * Into the disassembly, to a part whose callout holds: one notch is one step, the first
   * part; the scene glides there and stands still (src/core/scroll.ts).
   */
  await page.mouse.wheel(0, 120);
  await expect.poll(() => html(page).getAttribute('data-part')).not.toBe('');
  await page.waitForTimeout(1500);
  const before = await html(page).getAttribute('data-part');
  const share = (): Promise<number> =>
    page.evaluate(
      () => window.scrollY / (document.documentElement.scrollHeight - window.innerHeight),
    );
  const shareBefore = await share();

  await page.setViewportSize({ width: DESKTOP_FRAME.width, height: 700 });
  await page.waitForTimeout(600);
  await note(
    'share of the scroll before and after',
    `${String(shareBefore)} → ${String(await share())}`,
  );
  expect(Math.abs((await share()) - shareBefore)).toBeLessThan(0.002);
  await expect(html(page)).toHaveAttribute('data-part', before ?? '');

  await page.setViewportSize(DESKTOP_FRAME);
  await page.waitForTimeout(600);
  expect(Math.abs((await share()) - shareBefore)).toBeLessThan(0.002);
  await expect(html(page)).toHaveAttribute('data-part', before ?? '');
});

test('a wide window does not fetch the still frame of the notice', async ({ page }) => {
  test.setTimeout(120_000);
  const frames: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === DEVICE_CONFIG.stillFrame.src) {
      frames.push(request.url());
    }
  });
  await openReady(page);
  expect(frames).toEqual([]);
  /* Narrowed, the notice shows the frame. */
  await page.setViewportSize({ width: 900, height: DESKTOP_FRAME.height });
  await expect(page.locator('.gate__frame')).toBeVisible();
  await expect.poll(() => frames.length).toBe(1);
});

/*
 * The loader compiles only the tier the scene starts on (session 35, against the choice of
 * session 26): the shaders of the lower tiers, for low a program for every material of the
 * bike, wait for the step down, and the scene goes on after it. Throttling the CPU keeps the
 * frame rate low until the tier has stepped down twice.
 */
test('the lower tiers compile on the step down, not under the loader', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const hook = new EventTarget();
    hook.addEventListener('observe', (event) => {
      const detail = (event as CustomEvent<{ isWebGLRenderer?: boolean }>).detail;
      if (detail.isWebGLRenderer === true) {
        Object.assign(window, { renderer: detail });
      }
    });
    Object.assign(window, { __THREE_DEVTOOLS__: hook });
  });
  const programs = (): Promise<string[]> =>
    page.evaluate(() =>
      (
        window as unknown as { renderer: { info: { programs: { name: string; id: number }[] } } }
      ).renderer.info.programs.map((program) => `${program.name}#${String(program.id)}`),
    );
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('data-state', /^(intro|ready)$/, {
    timeout: READY_TIMEOUT,
  });
  await expect(html(page)).toHaveAttribute('data-quality', 'high');
  const loaded = new Set(await programs());

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 });
  await expect(html(page)).toHaveAttribute('data-quality', 'medium', { timeout: 60_000 });
  await expect(html(page)).toHaveAttribute('data-quality', 'low', { timeout: 60_000 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.waitForTimeout(500);

  const added = (await programs()).filter((program) => !loaded.has(program));
  await note('programs added by the steps down', added.join('\n'));
  /* Materials have names; the passes of the ambient occlusion do not. */
  expect(added.filter((program) => !program.startsWith('#')).length).toBeGreaterThan(0);
  const frame = () =>
    page.evaluate(
      () =>
        (window as unknown as { renderer: { info: { render: { frame: number } } } }).renderer.info
          .render.frame,
    );
  const before = await frame();
  await expect.poll(frame).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

/*
 * Accessibility and search (review points 33 to 36): the interface sits in <main> next to
 * the scene, the scene has a text alternative in the markup, a browser without JavaScript
 * gets a notice, and the small text of the scroll scene is 11 px at least.
 */

/** Elements of the interface that set text of their own, with their font sizes in px. */
const textSizes = (page: Page): Promise<{ text: string; size: number }[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#ui *')]
      .filter((element) =>
        [...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '',
        ),
      )
      .map((element) => ({
        text: element.textContent,
        size: Number.parseFloat(getComputedStyle(element).fontSize),
      })),
  );

test('the interface is in <main> next to the scene, the scene in words with it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openReady(page);
  const layout = await page.evaluate(() => {
    const main = document.querySelector('main');
    const ui = ['.hero', '.parts', '.callouts', '.orbit-hint', '.final', '.gate'];
    return {
      mains: document.querySelectorAll('main').length,
      stage: [...(document.getElementById('stage')?.children ?? [])].map((each) => each.tagName),
      inMain: ui.map((selector) => main?.querySelector(selector) !== null),
      outside: ui.filter((selector) =>
        [...document.querySelectorAll(selector)].some((element) => !main?.contains(element)),
      ),
      order: [...(main?.children ?? [])].map((each) => each.id || each.tagName),
    };
  });
  expect(layout.mains).toBe(1);
  /* Only the canvas in the scene's container: it listens for the drag orbit. */
  expect(layout.stage).toEqual(['CANVAS']);
  expect(layout.inMain).toEqual([true, true, true, true, true, true]);
  expect(layout.outside).toEqual([]);
  expect(layout.order).toEqual(['stage', 'ui', 'SECTION', 'NOSCRIPT']);

  const summary = page.locator('main > section.visually-hidden');
  await expect(summary.locator('li')).toHaveCount(Object.keys(OBJECT_SPECS).length);
  for (const spec of Object.values(OBJECT_SPECS)) {
    await expect(summary).toContainText(`${spec.title}: ${spec.facts.join('; ')}.`);
  }
  await expect(summary.getByRole('link', { name: COPY.final.upwork.label })).toHaveAttribute(
    'tabindex',
    '-1',
  );
  /* Hidden from sight: no box to see, and the canvas is still the screen readers' blank. */
  const box = await summary.boundingBox();
  expect((box?.width ?? 0) * (box?.height ?? 0)).toBeLessThanOrEqual(1);
  await expect(page.locator('#stage canvas')).toHaveAttribute('aria-hidden', 'true');
});

test('the page text is in the markup the server sends, before any script runs', async ({
  request,
}) => {
  const markup = await (await request.get('/')).text();
  expect(markup).toContain(`<h2 id="summary-title">${COPY.summary.title}</h2>`);
  expect(markup).toContain('<noscript><section class="gate">');
  expect(markup).toContain(COPY.noscript.text);
  expect(markup).not.toContain('<!-- page-text -->');
});

test('a browser without JavaScript shows a notice with the still frame', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: DESKTOP_FRAME });
  const page = await context.newPage();
  await page.goto('/');
  const gate = page.locator('.gate');
  await expect(gate).toBeVisible();
  await expect(gate.locator('.gate__title')).toHaveText(COPY.noscript.title);
  await expect(gate.locator('.gate__text')).toHaveText(COPY.noscript.text);
  const frame = gate.locator('.gate__frame');
  await expect(frame).toHaveAttribute('alt', COPY.noscript.image.alt);
  await expect
    .poll(() => frame.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(DEVICE_CONFIG.stillFrame.width);
  await context.close();
});

test('the text of the scroll scene is 11 px at least and fits on a laptop screen', async ({
  page,
}) => {
  test.setTimeout(120_000);
  /* A part of the longest layer name, Handlebars & headlight, with the parts list up. */
  const share = holdShare(SCROLL_PLANS.full, 'mirrors');
  for (const size of [
    { width: 1366, height: 657 },
    { width: 1280, height: 600 },
  ]) {
    await page.setViewportSize(size);
    await page.goto(`/?quality=low&scrollAt=${String(share)}`);
    await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
    const small = (await textSizes(page)).filter((each) => each.size < 11);
    expect(small).toEqual([]);
    /* The callouts' meta lines fit their blocks, so none runs into the leader line. */
    const overflowing = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.callout__meta')]
        .filter((meta) => meta.scrollWidth > meta.clientWidth)
        .map((meta) => meta.textContent),
    );
    expect(overflowing).toEqual([]);
    const list = await page.locator('.parts').boundingBox();
    await note(`parts list at ${String(size.width)}×${String(size.height)}`, JSON.stringify(list));
    expect(list?.y ?? -1).toBeGreaterThanOrEqual(0);
    expect((list?.y ?? 0) + (list?.height ?? Infinity)).toBeLessThanOrEqual(size.height);
  }
});

/** Largest difference of a colour channel between two PNG screenshots (base64), 0–255. */
async function maxDifference(page: Page, first: string, second: string): Promise<number> {
  return page.evaluate(
    async ([a, b]) => {
      const pixels = async (base64: string): Promise<Uint8ClampedArray> => {
        const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        if (context === null) {
          throw new Error('No 2D context');
        }
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      };
      const [left, right] = await Promise.all([pixels(a), pixels(b)]);
      let largest = 0;
      for (let index = 0; index < left.length; index += 1) {
        largest = Math.max(largest, Math.abs((left[index] ?? 0) - (right[index] ?? 0)));
      }
      return largest;
    },
    [first, second] as const,
  );
}

/*
 * Review point 24: the film noise changes every frame, and two screenshots of one still
 * differed by up to 8 of 255 (7 when this test was written). Stills (?view=, ?scrollAt=,
 * ?introAt=, ?driveOutAt=) hold the noise still, so the same still is the same picture with
 * the grain of the live page; what is left is a step of rounding now and then, in a few
 * pixels.
 */
test('a still is the same picture frame after frame: its film noise held still', async ({
  page,
  context,
}) => {
  test.setTimeout(150_000);
  const compare = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const shot = async (): Promise<string> =>
    (await cdp.send('Page.captureScreenshot', { format: 'png' })).data;
  await page.setViewportSize(DESKTOP_FRAME);
  const stills = [
    'view=threeQuarter',
    `scrollAt=${String(holdShare(SCROLL_PLANS.full, 'tank'))}`,
    'introAt=3',
    'driveOutAt=1',
  ];
  const differences: string[] = [];
  for (const still of stills) {
    await page.goto(`/?quality=high&${still}`);
    await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
    await page.waitForTimeout(400);
    const first = await shot();
    await page.waitForTimeout(400);
    const second = await shot();
    const difference = await maxDifference(compare, first, second);
    differences.push(`${still}: ${String(difference)}`);
    expect(difference, still).toBeLessThanOrEqual(1);
  }
  await note('largest difference of two frames of a still', differences.join('\n'));
});
