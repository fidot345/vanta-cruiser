import { expect, test, type Page } from '@playwright/test';

/**
 * Helpers shared by the stage specs: stills of the named views, a blank page on the app
 * origin that loads fixture images into a canvas (routed fixture URLs keep the canvas work
 * same-origin), tone measurements of a rect, and before | after preview sheets.
 */

export const READY_TIMEOUT = 45_000;
export const PHOTO_FRAME = { width: 1080, height: 1350 } as const;
export const DESKTOP_FRAME = { width: 1440, height: 900 } as const;
export const HERO_FRAME = { width: 1920, height: 1080 } as const;

export interface Frame {
  readonly width: number;
  readonly height: number;
}
/** [x, y, width, height] in the frame of the image it crops. */
export type Rect = readonly [number, number, number, number];

/** Renders a named view at high quality in its frame and saves the still to `path`. */
export async function renderView(
  page: Page,
  view: string,
  frame: Frame,
  path: string,
): Promise<void> {
  await page.setViewportSize(frame);
  await page.goto(`/?quality=high&view=${view}`);
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await page.screenshot({ path });
}

/** Opens the workbench; `fixtures` maps an image name to its path in the repository. */
export async function openWorkbench(
  page: Page,
  fixtures: Readonly<Record<string, string>>,
): Promise<void> {
  await page.route('**/__fixtures__/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    const path = fixtures[name];
    if (path === undefined) {
      await route.fulfill({
        contentType: 'text/html',
        body: '<body style="margin:0;background:#000"></body>',
      });
    } else {
      await route.fulfill({ path });
    }
  });
  await page.goto('/__fixtures__/index.html');
}

export interface Tones {
  /** Luma below 14 of 255. */
  dark: number;
  /** Luma above 200: highlights. */
  bright: number;
  /** Luma above 250: blown out. */
  clip: number;
  /** Local luma range above 30 in a 3×3 neighbourhood: crisp edges and highlights. */
  edge: number;
  mean: number;
  /** Luma of the darkest tenth of the pixels. */
  low: number;
}

/** Tones inside a rect of a fixture image, measured in the page. */
export async function tones(page: Page, src: string, rect: Rect): Promise<Tones> {
  return page.evaluate(
    async ({ src, rect }) => {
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
      const [x, y, w, h] = rect;
      const width = w + 2;
      const data = context.getImageData(x - 1, y - 1, width, h + 2).data;
      const luma = (i: number, j: number): number => {
        const k = (j * width + i) * 4;
        return 0.2126 * (data[k] ?? 0) + 0.7152 * (data[k + 1] ?? 0) + 0.0722 * (data[k + 2] ?? 0);
      };
      const values: number[] = [];
      let dark = 0;
      let bright = 0;
      let clip = 0;
      let edge = 0;
      let sum = 0;
      for (let j = 1; j <= h; j += 1) {
        for (let i = 1; i <= w; i += 1) {
          const value = luma(i, j);
          let low = value;
          let high = value;
          for (let dj = -1; dj <= 1; dj += 1) {
            for (let di = -1; di <= 1; di += 1) {
              const near = luma(i + di, j + dj);
              low = Math.min(low, near);
              high = Math.max(high, near);
            }
          }
          values.push(value);
          sum += value;
          dark += value < 14 ? 1 : 0;
          bright += value > 200 ? 1 : 0;
          clip += value > 250 ? 1 : 0;
          edge += high - low > 30 ? 1 : 0;
        }
      }
      const count = w * h;
      values.sort((a, b) => a - b);
      return {
        dark: dark / count,
        bright: bright / count,
        clip: clip / count,
        edge: edge / count,
        mean: sum / count,
        low: values[Math.floor(count / 10)] ?? 0,
      };
    },
    { src, rect },
  );
}

export const percent = (value: number): string => `${(value * 100).toFixed(1)} %`;

/** Attaches a measurement to the test report. */
export async function note(name: string, body: string): Promise<void> {
  await test.info().attach(name, { body, contentType: 'text/plain' });
}

/** One row of a sheet: fixture images side by side, each cropped to `crop` of `frame`. */
export interface SheetRow {
  sources: readonly string[];
  frame: Frame;
  /** The part of the frame to show; the whole frame by default. */
  crop?: Rect;
}

/** Draws rows of fixture images into one 1800 px wide sheet and saves it to `path`. */
export async function saveSheet(
  page: Page,
  rows: readonly SheetRow[],
  path: string,
): Promise<void> {
  const cells = rows.map(({ sources, frame, crop }) => ({
    sources: [...sources],
    rect: crop ?? ([0, 0, frame.width, frame.height] as const),
  }));
  const size = await page.evaluate(async (rows) => {
    document.body.replaceChildren();
    const gap = 8;
    const rowWidth = 1800;
    const heights = rows.map(({ sources, rect }) => {
      const cell = (rowWidth - gap * (sources.length - 1)) / sources.length;
      return Math.round(rect[3] * (cell / rect[2]));
    });
    const canvas = document.createElement('canvas');
    canvas.width = rowWidth;
    canvas.height = heights.reduce((sum, height) => sum + height, 0) + gap * (rows.length - 1);
    const context = canvas.getContext('2d');
    if (context === null) {
      throw new Error('2d canvas unavailable');
    }
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    let top = 0;
    for (const [index, { sources, rect }] of rows.entries()) {
      const cell = (rowWidth - gap * (sources.length - 1)) / sources.length;
      const height = heights[index] ?? 0;
      const [x, y, w, h] = rect;
      for (const [column, source] of sources.entries()) {
        const image = new Image();
        image.src = source;
        await image.decode();
        context.drawImage(image, x, y, w, h, column * (cell + gap), top, cell, height);
      }
      top += height + gap;
    }
    document.body.appendChild(canvas);
    return { width: canvas.width, height: canvas.height };
  }, cells);
  await page.setViewportSize(size);
  await page.locator('canvas').screenshot({ path });
}
