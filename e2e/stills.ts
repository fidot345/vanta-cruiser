import { expect, test, type Page } from '@playwright/test';
import { LIGHT_STUDIO_CONFIG } from '../src/config/studio.ts';

/**
 * Helpers shared by the stage specs: stills of the named views, a blank page on the app
 * origin that loads fixture images into a canvas (routed fixture URLs keep the canvas work
 * same-origin), tone measurements of a rect, and before | after preview sheets.
 */

export const READY_TIMEOUT = 45_000;

/**
 * The obsidian studio is on (src/config/studio.ts). Checks tuned to it skip while the light
 * studio is on, with this reason; e2e/stage-10.spec.ts checks the light one.
 */
export const OBSIDIAN_STUDIO = !LIGHT_STUDIO_CONFIG.enabled;
export const OBSIDIAN_ONLY = 'checks the obsidian studio; the light one is on (stage-10.spec.ts)';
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

/**
 * Waits on a live page until the studio has turned light after the drive-in
 * (LIGHT_STUDIO_CONFIG.reveal); at once with the obsidian studio, which does not turn.
 */
export async function studioSettled(page: Page): Promise<void> {
  await expect(page.locator('html')).not.toHaveAttribute('data-studio', 'dark', {
    timeout: 15_000,
  });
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

/** Raw RGBA bytes of a rect of a fixture image, row by row. */
export async function pixels(page: Page, src: string, rect: Rect): Promise<number[]> {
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
      return Array.from(context.getImageData(x, y, w, h).data);
    },
    { src, rect },
  );
}

export type Rgb = readonly [number, number, number];

/** Mean colour of RGBA bytes. */
export function meanColour(bytes: readonly number[]): Rgb {
  const sum = [0, 0, 0];
  for (let k = 0; k < bytes.length; k += 4) {
    sum[0] = (sum[0] ?? 0) + (bytes[k] ?? 0);
    sum[1] = (sum[1] ?? 0) + (bytes[k + 1] ?? 0);
    sum[2] = (sum[2] ?? 0) + (bytes[k + 2] ?? 0);
  }
  const count = bytes.length / 4;
  return [(sum[0] ?? 0) / count, (sum[1] ?? 0) / count, (sum[2] ?? 0) / count];
}

export const luma = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export const rgbText = (colour: Rgb): string => colour.map((value) => value.toFixed(1)).join(', ');

/** A `#rrggbb` token of tokens.css as 0–255 channels, read from an open page of the site. */
export async function tokenColour(page: Page, token: string): Promise<Rgb> {
  const value = await page.evaluate(
    (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
    token,
  );
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
  if (hex === undefined) {
    throw new Error(`${token} is not a #rrggbb colour: "${value}"`);
  }
  const channel = (at: number): number => Number.parseInt(hex.slice(at, at + 2), 16);
  return [channel(0), channel(2), channel(4)];
}

/**
 * The obsidian studio on screen (session 20): a cold blue-black no lighter than its main tone
 * (`--color-obsidian`, see tokenColour), which the vignette only darkens towards the corners.
 * Light from the rig must not reach it.
 */
export function expectStudio(colour: Rgb, mainTone: Rgb, where: string): void {
  const [r, g, b] = colour;
  expect(luma(colour), where).toBeLessThan(luma(mainTone) + 1.5);
  expect(b, where).toBeGreaterThan(r);
  expect(b, where).toBeGreaterThanOrEqual(g);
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
  /** A part of its own for each image instead (a photo beside a render), one shape for all. */
  crops?: readonly Rect[];
}

/** Draws rows of fixture images into one 1800 px wide sheet and saves it to `path`. */
export async function saveSheet(
  page: Page,
  rows: readonly SheetRow[],
  path: string,
): Promise<void> {
  const cells = rows.map(({ sources, frame, crop, crops }) => {
    const rect = crop ?? ([0, 0, frame.width, frame.height] as const);
    return { sources: [...sources], rects: sources.map((_, i) => crops?.[i] ?? rect) };
  });
  const size = await page.evaluate(async (rows) => {
    document.body.replaceChildren();
    const gap = 8;
    const rowWidth = 1800;
    const heights = rows.map(({ sources, rects }) => {
      const cell = (rowWidth - gap * (sources.length - 1)) / sources.length;
      const [, , w, h] = rects[0] ?? [0, 0, 1, 1];
      return Math.round(h * (cell / w));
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
    for (const [index, { sources, rects }] of rows.entries()) {
      const cell = (rowWidth - gap * (sources.length - 1)) / sources.length;
      const height = heights[index] ?? 0;
      for (const [column, source] of sources.entries()) {
        const [x, y, w, h] = rects[column] ?? [0, 0, 1, 1];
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
