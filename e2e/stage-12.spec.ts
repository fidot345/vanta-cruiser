import { expect, test, type Page } from '@playwright/test';
import { DEVICE_CONFIG } from '../src/config/device.ts';
import { LIGHT_STUDIO_CONFIG } from '../src/config/studio.ts';
import { SCROLL_PLANS, explodedShare, finalShare, holdShare } from './scroll-plan.ts';
import {
  DESKTOP_FRAME,
  READY_TIMEOUT,
  note,
  openWorkbench,
  saveSheet,
  type Frame,
} from './stills.ts';

/**
 * Stage 12 (session 31f), the text over the light studio: black, in Archivo, and no pale shade
 * behind the parts list; an outline of the letters, in the studio's tone, keeps them readable
 * over the parts of the bike (src/styles/base.css). Checked on every step of the disassembly.
 * The dark drive-in and the turn of the text to black are in stage-11.spec.ts.
 * Previews in docs/previews/stage-12-*.png; the sheet sets them beside the stills of `main`
 * before this stage (stage-12-before-*.png), which later runs keep.
 */

const PREVIEWS = 'docs/previews';
const FULL = SCROLL_PLANS.full;
/** The narrowest window the scene runs in. */
const NARROW_FRAME: Frame = { width: DEVICE_CONFIG.minViewportWidth, height: 768 };

const STILLS = [
  { name: 'hero', share: 0, frame: DESKTOP_FRAME },
  { name: 'wheel-rear', share: holdShare(FULL, 'wheel-rear'), frame: DESKTOP_FRAME },
  { name: 'fender-rear', share: holdShare(FULL, 'fender-rear'), frame: DESKTOP_FRAME },
  { name: 'belt-drive', share: holdShare(FULL, 'belt-drive'), frame: DESKTOP_FRAME },
  { name: 'exploded', share: explodedShare(FULL), frame: DESKTOP_FRAME },
  { name: 'final', share: finalShare(FULL), frame: DESKTOP_FRAME },
  { name: 'narrow', share: holdShare(FULL, 'fender-rear'), frame: NARROW_FRAME },
] as const;

/** The steps in as many tests, which can run side by side (--fully-parallel). */
const PARTS = 4;

/** Least contrast of the letters with what is right beside them, over anything behind them. */
const LEAST_CONTRAST = 3.3;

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

/** Styles of the test after the page's own; a sheet made in script, as the page's CSP asks. */
const setStyles = (page: Page, ...styles: string[]): Promise<void> =>
  page.evaluate((texts) => {
    document.adoptedStyleSheets = texts.map((text) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      return sheet;
    });
  }, styles);

/** Stills: the hint stands, and a row takes its colour at once. */
const STILL = '.hero__hint-pulse { animation: none } .parts__button { transition: none }';

async function openStill(page: Page, share: number, quality: 'high' | 'low'): Promise<void> {
  await page.goto(`/?quality=${quality}&scrollAt=${String(share)}`);
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await expect(page.locator('html')).toHaveAttribute('data-studio', 'light');
  await setStyles(page, STILL);
  await nextFrames(page);
}

/** A screenshot with a style on the page for as long as it is taken, base64. */
async function shotWith(page: Page, content: string): Promise<string> {
  await setStyles(page, STILL, content);
  await nextFrames(page);
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  await cdp.detach();
  await setStyles(page, STILL);
  return data;
}

const TEXTS =
  '.parts__number, .parts__name, .parts__heading, .parts__counter, .callout__meta, .callout__title, .callout__facts li, .orbit-hint';

interface Legibility {
  text: string;
  /** Contrast (WCAG) of the letters' strokes with the pixels right beside them. */
  ratio: number;
}

interface Reading {
  texts: Legibility[];
  /**
   * Largest mean change of the picture under the parts list, 0–255, in tiles of 8 × 8 pixels
   * away from its letters and lines: what a shade behind the text would add.
   */
  shade: number;
}

/**
 * Reads the text on screen from three shots: the page as it is, the scene without the text and
 * the text alone, white on black, which tells the letters from what is behind them.
 */
async function readText(page: Page, bench: Page): Promise<Reading> {
  const boxes = await page.evaluate((selector) => {
    const box = (target: Element | Range) => {
      const { x, y, width, height } = target.getBoundingClientRect();
      return [x - 2, y - 1, width + 4, height + 2].map(Math.round);
    };
    const list = document.querySelector('.parts');
    return {
      list: list === null ? [] : box(list),
      texts: [...document.querySelectorAll(selector)]
        .filter((element) => getComputedStyle(element).visibility === 'visible')
        .map((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return { text: element.textContent, box: box(range) };
        }),
    };
  }, TEXTS);
  const shot = await shotWith(page, '');
  const scene = await shotWith(page, '#ui { opacity: 0 }');
  const letters = await shotWith(
    page,
    `html, body { background: #000 !important } #stage { opacity: 0 }
     #ui * { color: #fff !important; border-color: #fff !important; text-shadow: none !important }`,
  );
  return bench.evaluate(
    async ({ shot, scene, letters, boxes }) => {
      const load = async (base64: string): Promise<ImageData> => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        if (context === null) {
          throw new Error('2d canvas unavailable');
        }
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, canvas.width, canvas.height);
      };
      const [page, ground, mask] = await Promise.all([load(shot), load(scene), load(letters)]);
      const { width, height } = page;
      const linear = (value: number): number => {
        const c = value / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      const luminance = (k: number): number =>
        0.2126 * linear(page.data[k] ?? 0) +
        0.7152 * linear(page.data[k + 1] ?? 0) +
        0.0722 * linear(page.data[k + 2] ?? 0);
      const cover = (i: number, j: number): number => mask.data[(j * width + i) * 4] ?? 0;
      const mean = (values: number[]): number =>
        values.reduce((sum, value) => sum + value, 0) / values.length;

      const texts = boxes.texts.map(({ text, box: [x = 0, y = 0, w = 0, h = 0] }) => {
        const strokes: number[] = [];
        const beside: number[] = [];
        for (let j = Math.max(y, 1); j < Math.min(y + h, height - 1); j += 1) {
          for (let i = Math.max(x, 1); i < Math.min(x + w, width - 1); i += 1) {
            if (cover(i, j) > 170) {
              strokes.push(luminance((j * width + i) * 4));
            } else if (
              cover(i, j) < 40 &&
              Math.max(cover(i + 1, j), cover(i - 1, j), cover(i, j + 1), cover(i, j - 1)) > 100
            ) {
              beside.push(luminance((j * width + i) * 4));
            }
          }
        }
        const [high = 0, low = 0] = [mean(strokes), mean(beside)].sort((a, b) => b - a);
        return { text, ratio: (high + 0.05) / (low + 0.05) };
      });

      /* The list with the margin its shade used to take, in tiles clear of the letters. */
      const [x = 0, y = 0, w = 0, h = 0] = boxes.list;
      let shade = 0;
      for (let top = Math.max(y - 48, 2); top + 10 < Math.min(y + h + 48, height); top += 8) {
        for (let left = x - 48; left + 10 < Math.min(x + w + 32, width); left += 8) {
          let ink = 0;
          let change = 0;
          for (let j = top - 2; j < top + 10; j += 1) {
            for (let i = left - 2; i < left + 10; i += 1) {
              const k = (j * width + i) * 4;
              ink += cover(i, j);
              if (i >= left && i < left + 8 && j >= top && j < top + 8) {
                change += (page.data[k + 1] ?? 0) - (ground.data[k + 1] ?? 0);
              }
            }
          }
          if (ink === 0) {
            shade = Math.max(shade, Math.abs(change / 64));
          }
        }
      }
      return { texts, shade };
    },
    { shot, scene, letters, boxes },
  );
}

/** Rows of the list and titles that break onto a second line, and text wider than its block. */
const broken = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '.parts__name, .callout__meta, .callout__title, .callout__facts li, .hero__line, .final__title, .orbit-hint',
      ),
    ]
      .filter((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top)));
        return lines.size > 1 || element.scrollWidth > element.clientWidth + 1;
      })
      .map((element) => element.textContent),
  );

test.skip(!LIGHT_STUDIO_CONFIG.enabled, 'the light studio is off (src/config/studio.ts)');

test('black text in Archivo on the light studio, before | after', async ({ page }) => {
  test.setTimeout(150_000);
  for (const { name, share, frame } of STILLS) {
    await page.setViewportSize(frame);
    await openStill(page, share, 'high');
    await page.screenshot({ path: `${PREVIEWS}/stage-12-${name}.png` });
  }
  const styles = await page.evaluate(
    (selectors) =>
      selectors.map((selector) => {
        const element = document.querySelector(selector);
        const style = element === null ? null : getComputedStyle(element);
        return { selector, colour: style?.color ?? '', family: style?.fontFamily ?? '' };
      }),
    [
      '.hero__title',
      '.hero__author',
      '.hero__hint-text',
      '.callout__meta',
      '.callout__title',
      '.callout__facts',
      '.parts__heading',
      '.parts__counter',
      '.parts__number',
      '.parts__item[data-state="active"] .parts__button',
      '.orbit-hint',
      '.final__title',
      '.final__button',
    ],
  );
  for (const { selector, colour, family } of styles) {
    const [r = 255, g = 255, b = 255, alpha = 1] = (colour.match(/[\d.]+/g) ?? []).map(Number);
    expect(Math.max(r, g, b), selector).toBeLessThan(8);
    expect(alpha, selector).toBeGreaterThan(0.8);
    expect(family, selector).toContain('Archivo Variable');
  }
  /* The font itself, not its fallback, at the text's weight and at the titles' width. */
  const faces = await page.evaluate(() =>
    [...document.fonts].map(({ family, status, stretch }) => ({ family, status, stretch })),
  );
  expect(faces.map(({ status, stretch }) => `${status} ${stretch}`)).toEqual(['loaded 100% 125%']);
  expect(faces[0]?.family).toContain('Archivo Variable');

  await openWorkbench(
    page,
    Object.fromEntries(
      STILLS.flatMap(({ name }) => [
        [`before-${name}.png`, `${PREVIEWS}/stage-12-before-${name}.png`],
        [`after-${name}.png`, `${PREVIEWS}/stage-12-${name}.png`],
      ]),
    ),
  );
  await saveSheet(
    page,
    STILLS.map(({ name, frame }) => ({
      sources: [`before-${name}.png`, `after-${name}.png`],
      frame,
    })),
    `${PREVIEWS}/stage-12-sheet.png`,
  );
});

for (let part = 0; part < PARTS; part += 1) {
  const steps = FULL.steps.filter((_, index) => index % PARTS === part);
  test(`every step, ${String(part + 1)} of ${String(PARTS)}: the text reads over the bike, no shade behind it`, async ({
    page,
    context,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(DESKTOP_FRAME);
    const bench = await context.newPage();
    await page.bringToFront();
    const report: string[] = [];
    for (const { id } of steps) {
      await openStill(page, holdShare(FULL, id), 'low');
      expect(await broken(page), id).toEqual([]);
      const { texts, shade } = await readText(page, bench);
      /* 35 rows of two texts, the list's header and the callout's lines. */
      expect(texts.length, id).toBeGreaterThanOrEqual(76);
      const [worst] = [...texts].sort((a, b) => a.ratio - b.ratio);
      report.push(
        `${id}: ${(worst?.ratio ?? 0).toFixed(2)} : 1 at "${worst?.text ?? ''}", shade ${shade.toFixed(2)}`,
      );
      expect(worst?.ratio ?? 0, `${id}: ${worst?.text ?? ''}`).toBeGreaterThan(LEAST_CONTRAST);
      expect(shade, id).toBeLessThan(1);
    }
    await note('least contrast and shade by step', report.join('\n'));
  });
}

test('the narrowest window: nothing breaks, the title is clear of the bike, the text reads', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize(NARROW_FRAME);
  const bench = await context.newPage();
  await page.bringToFront();
  await openStill(page, 0, 'high');
  expect(await broken(page)).toEqual([]);
  /* Under the title there is only the studio: the darkest pixel is far from the black bike. */
  const [x, y, width, height] = await page.locator('.hero__title').evaluate((title) => {
    const range = document.createRange();
    range.selectNodeContents(title);
    const box = range.getBoundingClientRect();
    return [box.x, box.y, box.width, box.height] as const;
  });
  const scene = await shotWith(page, '#ui { opacity: 0 }');
  const darkest = await bench.evaluate(
    async ({ scene, rect }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${scene}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      if (context === null) {
        throw new Error('2d canvas unavailable');
      }
      context.drawImage(image, 0, 0);
      const [x, y, w, h] = rect;
      return context
        .getImageData(x, y, w, h)
        .data.reduce((low, value, k) => (k % 4 === 1 ? Math.min(low, value) : low), 255);
    },
    { scene, rect: [x, y, width, height] as const },
  );
  await note('darkest pixel under the title', String(darkest));
  expect(darkest).toBeGreaterThan(150);

  for (const id of ['wheel-rear', 'mirrors', 'fender-rear', 'pushrod-covers'] as const) {
    await openStill(page, holdShare(FULL, id), 'high');
    expect(await broken(page), id).toEqual([]);
    const { texts, shade } = await readText(page, bench);
    const [worst] = [...texts].sort((a, b) => a.ratio - b.ratio);
    expect(worst?.ratio ?? 0, `${id}: ${worst?.text ?? ''}`).toBeGreaterThan(LEAST_CONTRAST);
    expect(shade, id).toBeLessThan(1);
  }
});
