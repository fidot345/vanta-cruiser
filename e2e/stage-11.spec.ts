import { expect, test, type Page } from '@playwright/test';
import { INTRO_CONFIG } from '../src/config/intro.ts';
import { LIGHT_STUDIO_CONFIG } from '../src/config/studio.ts';
import {
  DESKTOP_FRAME,
  READY_TIMEOUT,
  luma,
  meanColour,
  note,
  openWorkbench,
  pixels,
  saveSheet,
  type Rect,
  type Rgb,
} from './stills.ts';

/**
 * Stage 11 (session 31e), the drive-in by its colours of before the light studio: the bike
 * rolls out of the dark, and only once it has stopped and the drive-in has ended the studio
 * turns light, the backdrop, the floor, the light, the reflections and the text together
 * (LIGHT_STUDIO_CONFIG.reveal). Checked on stills all the way, on the live page (also loaded
 * again, scrolled meanwhile, with reduced motion and on the low tier); the replay after the
 * ride-off is in stage-5b.spec.ts.
 * Previews in docs/previews/stage-11-*.png; the sheet sets them beside the drive-in of `main`
 * before this stage (stage-11-before-*.png), which later runs keep.
 */

const PREVIEWS = 'docs/previews';
const { full, reduced, text } = LIGHT_STUDIO_CONFIG.reveal;
const DRIVE_IN = INTRO_CONFIG.full.duration;
/** A moment of the change, as a share of its length, s of ?introAt=. */
const change = (share: number): number => DRIVE_IN + full.delay + share * full.duration;

/** Name, moment and the frame of before beside it: from the stop on that one stood still. */
const FRAMES = [
  { name: 'flash', at: 0.84, before: 'flash' },
  { name: 'midway', at: 1.6, before: 'midway' },
  { name: 'near', at: 2.4, before: 'near' },
  { name: 'stop', at: 3.3, before: 'stop' },
  { name: 'end', at: DRIVE_IN, before: 'end' },
  { name: 'turn-1', at: change(0.3), before: 'end' },
  { name: 'turn-2', at: change(0.44), before: 'end' },
  { name: 'turn-3', at: change(0.62), before: 'end' },
  { name: 'light', at: change(1), before: 'end' },
] as const;

/** The studio in the top left corner region and over the bike, clear of the bike and the text. */
const CORNER: Rect = [40, 60, 200, 80];
const ABOVE: Rect = [560, 8, 120, 30];
/** Beside the bike from the backdrop over the horizon to the floor, under the hero text. */
const SIDE_STRIP: Rect = [1250, 330, 170, 520];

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

/** A colour of the page, `rgb()` or `color(srgb …)`, as 0–255 channels and an alpha. */
function parseColour(value: string): { rgb: Rgb; alpha: number } {
  const [r = 0, g = 0, b = 0, alpha = 1] = (value.match(/[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  const scale = value.startsWith('rgb') ? 1 : 255;
  return { rgb: [r * scale, g * scale, b * scale], alpha };
}

const linear = (value: number): number => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgb): number =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

function contrast(colour: string, ground: Rgb): number {
  const { rgb, alpha } = parseColour(colour);
  const over = (i: 0 | 1 | 2): number => rgb[i] * alpha + ground[i] * (1 - alpha);
  const [high = 0, low = 0] = [luminance([over(0), over(1), over(2)]), luminance(ground)].sort(
    (a, b) => b - a,
  );
  return (high + 0.05) / (low + 0.05);
}

const TEXTS = ['.hero__title', '.hero__author', '.hero__hint-text'] as const;

/** Colour and box of each text of the hero, and the page without the letters, their shades kept. */
async function heroTexts(page: Page): Promise<{ selector: string; colour: string; box: Rect }[]> {
  return page.evaluate((selectors) => {
    const found = selectors.map((selector) => {
      const element = document.querySelector(selector);
      if (element === null) {
        throw new Error(`no ${selector}`);
      }
      const { x, y, width, height } = element.getBoundingClientRect();
      return {
        selector,
        colour: getComputedStyle(element).color,
        box: [Math.round(x), Math.round(y), Math.round(width), Math.round(height)] as const,
      };
    });
    document.querySelectorAll<HTMLElement>('.hero *').forEach((element) => {
      element.style.setProperty('color', 'transparent', 'important');
    });
    return found;
  }, TEXTS);
}

/** Mean luma of a corner of the live page. */
async function studioLuma(page: Page, bench: Page): Promise<number> {
  const [x, y, width, height] = CORNER;
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    clip: { x, y, width, height, scale: 1 },
  });
  await cdp.detach();
  const src = `data:image/png;base64,${data}`;
  return luma(meanColour(await pixels(bench, src, [0, 0, width, height])));
}

test.skip(!LIGHT_STUDIO_CONFIG.enabled, 'the light studio is off (src/config/studio.ts)');

test('the bike rolls out of the dark; then the studio turns light evenly, its text readable', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize(DESKTOP_FRAME);
  const texts = new Map<string, Awaited<ReturnType<typeof heroTexts>>>();
  for (const { name, at } of FRAMES) {
    await page.goto(`/?quality=high&introAt=${String(at)}`);
    await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
    await expect(html(page)).toHaveAttribute('data-studio', name === 'light' ? 'light' : 'dark');
    await page.locator('.hero__hint-pulse').evaluate((element) => {
      element.getAnimations().forEach((animation) => {
        animation.cancel();
      });
    });
    await nextFrames(page);
    await page.screenshot({ path: `${PREVIEWS}/stage-11-${name}.png` });
    if (at >= DRIVE_IN) {
      texts.set(name, await heroTexts(page));
      await nextFrames(page);
      await page.screenshot({ path: test.info().outputPath(`${name}-ground.png`) });
    }
  }

  const befores = [...new Set(FRAMES.map(({ before }) => before))];
  await openWorkbench(page, {
    ...Object.fromEntries(
      befores.map((name) => [`before-${name}.png`, `${PREVIEWS}/stage-11-before-${name}.png`]),
    ),
    ...Object.fromEntries(
      FRAMES.map(({ name }) => [`${name}.png`, `${PREVIEWS}/stage-11-${name}.png`]),
    ),
    ...Object.fromEntries(
      [...texts.keys()].map((name) => [
        `${name}-ground.png`,
        test.info().outputPath(`${name}-ground.png`),
      ]),
    ),
  });
  await saveSheet(
    page,
    FRAMES.map(({ name, before }) => ({
      sources: [`before-${before}.png`, `${name}.png`],
      frame: DESKTOP_FRAME,
    })),
    `${PREVIEWS}/stage-11-sheet.png`,
  );

  const report: string[] = [];
  const corner: number[] = [];
  for (const { name, at } of FRAMES) {
    const tone = luma(meanColour(await pixels(page, `${name}.png`, CORNER)));
    const above = luma(meanColour(await pixels(page, `${name}.png`, ABOVE)));
    corner.push(tone);
    report.push(`${name} ${at.toFixed(2)} s: corner ${tone.toFixed(1)}, above ${above.toFixed(1)}`);
    if (at <= DRIVE_IN) {
      /* The dark studio to the end of the drive-in: no lighter than its glow. */
      expect(tone, name).toBeLessThan(30);
      expect(above, name).toBeLessThan(45);
    }
    if (at < DRIVE_IN) {
      continue;
    }
    /* The backdrop runs into the floor without a line, whichever of the two floors shows. */
    const [x, y, width, height] = SIDE_STRIP;
    const strip = await pixels(page, `${name}.png`, SIDE_STRIP);
    const rows = Array.from({ length: height }, (_, row) =>
      luma(meanColour(strip.slice(row * width * 4, (row + 1) * width * 4))),
    );
    const steps = rows.slice(1).map((value, i) => Math.abs(value - (rows[i] ?? 0)));
    const largest = Math.max(...steps);
    report.push(
      `  largest row step ${largest.toFixed(2)} at x ${String(x)}, y ${String(y + steps.indexOf(largest))}`,
    );
    expect(largest, name).toBeLessThan(2.5);
    for (const { selector, colour, box } of texts.get(name) ?? []) {
      const ground = meanColour(await pixels(page, `${name}-ground.png`, box));
      const ratio = contrast(colour, ground);
      report.push(`  ${selector} ${ratio.toFixed(2)} : 1 on ${luma(ground).toFixed(0)}`);
      expect(ratio, `${selector}, ${name}`).toBeGreaterThan(3.9);
    }
  }
  await note('the drive-in and the change', report.join('\n'));
  const after = corner.slice(FRAMES.findIndex(({ name }) => name === 'end'));
  for (const [i, tone] of after.slice(1).entries()) {
    expect(tone).toBeGreaterThan((after[i] ?? 0) + 15);
  }
  expect(corner.at(-1)).toBeGreaterThan(180);
});

/** Frames of the live page: its state and the ink in the title, one record for each change. */
interface Moment {
  at: number;
  state: string;
  studio: string;
  ink: number;
  scrollY: number;
}

async function recordMoments(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const moments: Moment[] = [];
    Object.assign(window, { moments });
    const tick = (): void => {
      const root = document.documentElement;
      const hero = document.querySelector('.hero');
      const share = hero === null ? '' : getComputedStyle(hero).getPropertyValue('--studio-ink');
      const next = {
        state: root.dataset.state ?? '',
        studio: root.dataset.studio ?? '',
        ink: Number.parseFloat(share === '' ? '0' : share),
        scrollY: window.scrollY,
      };
      const last = moments.at(-1);
      if (last?.state !== next.state || last.studio !== next.studio || last.ink !== next.ink) {
        moments.push({ at: performance.now(), ...next });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** Checks one live drive-in: dark to its end, the change after it, at its length. */
async function expectChange(page: Page, plan: typeof full): Promise<void> {
  const moments = await page.evaluate(() => (window as unknown as { moments: Moment[] }).moments);
  const ready = moments.find(({ state }) => state === 'ready');
  const light = moments.find(({ studio }) => studio === 'light');
  expect(ready?.studio).toBe('dark');
  expect(moments.filter(({ state }) => state === 'intro').length).toBeGreaterThan(0);
  for (const { state, studio, ink } of moments) {
    if (state === 'intro') {
      expect(studio).toBe('dark');
      expect(ink).toBe(0);
    }
  }
  /* The ink only comes, never goes back. */
  const inks = moments.filter(({ studio }) => studio === 'dark').map(({ ink }) => ink);
  expect(inks).toEqual([...inks].sort((a, b) => a - b));
  const seconds = ((light?.at ?? 0) - (ready?.at ?? 0)) / 1000;
  await note('from the end of the drive-in to the light studio', `${seconds.toFixed(2)} s`);
  /* Long frames count as short ones, so a slow machine takes longer, never less. */
  expect(seconds).toBeGreaterThan((plan.delay + plan.duration) * 0.95);
  expect(seconds).toBeLessThan((plan.delay + plan.duration) * 2.5);
}

for (const { name, query, motion, plan } of [
  { name: 'high', query: 'quality=high', motion: 'no-preference', plan: full },
  { name: 'low', query: 'quality=low', motion: 'no-preference', plan: full },
  { name: 'reduced motion', query: 'quality=high', motion: 'reduce', plan: reduced },
] as const) {
  test(`live, ${name}: dark until the bike stands, light after it, and again on a reload`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({ viewport: DESKTOP_FRAME, reducedMotion: motion });
    const page = await context.newPage();
    const bench = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.bringToFront();
    await recordMoments(page);
    for (const visit of ['first', 'reloaded']) {
      await (visit === 'first' ? page.goto(`/?${query}`) : page.reload());
      await expect(html(page)).toHaveAttribute('data-state', 'intro', { timeout: READY_TIMEOUT });
      /* The wheel and the keys do nothing during the drive-in, and nothing of them is kept. */
      await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
      await page.mouse.wheel(0, 1600);
      await page.keyboard.press('End');
      expect(await studioLuma(page, bench), visit).toBeLessThan(30);
      await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
      await expect(html(page)).toHaveAttribute('data-studio', 'light', { timeout: 20_000 });
      await nextFrames(page);
      expect(await page.evaluate(() => window.scrollY), visit).toBe(0);
      expect(await studioLuma(page, bench), visit).toBeGreaterThan(180);
      await expectChange(page, plan);
    }
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('scrolled while it turns: the bike comes apart and the studio still ends up light', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize(DESKTOP_FRAME);
  await recordMoments(page);
  await page.goto('/?quality=high');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT + 13_000,
  });
  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  for (let i = 0; i < 4; i += 1) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(80);
  }
  await expect(html(page)).toHaveAttribute('data-phase', 'disassembly', { timeout: 8000 });
  await expect(html(page)).toHaveAttribute('data-studio', 'light', { timeout: 20_000 });
  await expectChange(page, full);
  /* The parts list, up meanwhile, is in the ink of the light studio like the rest of the text. */
  const colours = await page.evaluate(() =>
    ['.parts', '.callouts', '.hero'].map((selector) => {
      const element = document.querySelector<HTMLElement>(selector);
      return element === null
        ? ''
        : `${getComputedStyle(element).color} ${element.style.getPropertyValue('--studio-ink')}`;
    }),
  );
  expect(new Set(colours).size).toBe(1);
  expect(luma(parseColour(colours[0] ?? '').rgb)).toBeLessThan(40);
  expect(text.turnWidth).toBeLessThan(0.25);
});
