import { expect, test, type Page } from '@playwright/test';

/**
 * Stage 3c (shape) checks and previews. In the photo's own frame (?view=reference at
 * 1080×1350) the assembled bike still matches the end of stage 3b outside the reshaped
 * parts, and photo | before | after comparisons of each reshaped part go to docs/previews,
 * each with its close-up before | after underneath. "Before" is the stage 3b reference
 * preview and the close-ups saved before the edits (stage-3c-before-*.png).
 * Images reach the page through routed fixture URLs, so the canvas work stays same-origin.
 */

const READY_TIMEOUT = 45_000;
const PHOTO_FRAME = { width: 1080, height: 1350 };
const DESKTOP_FRAME = { width: 1440, height: 900 };
const RENDER_FILE = 'test-results/stage-3c-reference-render.png';
const CLOSE_VIEWS = [
  'closeExhaust',
  'closeRear',
  'closeTank',
  'closeEngine',
  'closeEngineLeft',
] as const;
type CloseView = (typeof CLOSE_VIEWS)[number];

/** [x, y, width, height] in the 1080×1350 frame (or the 1440×900 close-up frame). */
type Rect = readonly [number, number, number, number];

/**
 * Regions of the photo frame the reshaped parts cover: exhaust, rear fender and seat,
 * engine with the air cleaner and oil tank panels, tank, and the floor shadows under them.
 */
const EDITED: readonly Rect[] = [
  [0, 420, 670, 600],
  [300, 400, 330, 60],
];

/** Per part: crop of the photo frame and, if any, the close-up view with its crop. */
const PARTS: readonly { name: string; rect: Rect; close: CloseView | null; closeRect: Rect }[] = [
  {
    name: 'exhaust',
    rect: [0, 600, 640, 360],
    close: 'closeExhaust',
    closeRect: [180, 120, 1140, 620],
  },
  { name: 'rear', rect: [0, 540, 360, 300], close: 'closeRear', closeRect: [220, 200, 820, 560] },
  {
    name: 'tank',
    rect: [290, 410, 340, 240],
    close: 'closeTank',
    closeRect: [280, 200, 1000, 560],
  },
  {
    name: 'air-cleaner',
    rect: [270, 580, 260, 190],
    close: 'closeEngine',
    closeRect: [560, 150, 480, 300],
  },
  {
    name: 'engine',
    rect: [160, 560, 500, 400],
    close: 'closeEngineLeft',
    closeRect: [200, 80, 820, 620],
  },
  { name: 'overall', rect: [0, 0, 1080, 1350], close: null, closeRect: [0, 0, 0, 0] },
];

const FIXTURES: Readonly<Record<string, string>> = {
  'photo.jpg': 'docs/reference.jpg',
  'before.png': 'docs/previews/stage-3b-reference.png',
  'after.png': RENDER_FILE,
  ...Object.fromEntries(
    CLOSE_VIEWS.flatMap((view) => [
      [`before-${view}.png`, `docs/previews/stage-3c-before-${view}.png`],
      [`after-${view}.png`, `test-results/stage-3c-${view}.png`],
    ]),
  ),
};

async function render(page: Page, view: string, frame: typeof PHOTO_FRAME, path: string) {
  await page.setViewportSize(frame);
  await page.goto(`/?quality=high&view=${view}`);
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await page.screenshot({ path });
}

/** A blank page on the app origin that can load the fixture images into a canvas. */
async function openWorkbench(page: Page): Promise<void> {
  await page.route('**/__fixtures__/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    const path = FIXTURES[name];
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

test('assembled bike matches stage 3b outside the reshaped parts', async ({ page }) => {
  test.setTimeout(120_000);
  await render(page, 'reference', PHOTO_FRAME, RENDER_FILE);
  await openWorkbench(page);
  const outside = await page.evaluate(async (masks) => {
    const pixels = async (src: string): Promise<Uint8ClampedArray> => {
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
      return context.getImageData(0, 0, image.width, image.height).data;
    };
    const [a, b] = await Promise.all([pixels('before.png'), pixels('after.png')]);
    const width = 1080;
    let counted = 0;
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) {
      const x = (i / 4) % width;
      const y = Math.floor(i / 4 / width);
      if (masks.some(([mx, my, mw, mh]) => x >= mx && x < mx + mw && y >= my && y < my + mh)) {
        continue;
      }
      counted += 1;
      const delta = Math.max(
        Math.abs((a[i] ?? 0) - (b[i] ?? 0)),
        Math.abs((a[i + 1] ?? 0) - (b[i + 1] ?? 0)),
        Math.abs((a[i + 2] ?? 0) - (b[i + 2] ?? 0)),
      );
      if (delta > 24) {
        changed += 1;
      }
    }
    return (100 * changed) / counted;
  }, EDITED);
  await test.info().attach('changed outside the reshaped parts, %', {
    body: outside.toFixed(3),
    contentType: 'text/plain',
  });
  /* Film grain differs per frame; the untouched parts must stay as they were. */
  expect(outside).toBeLessThan(0.6);
});

test('photo | before | after of the reshaped parts, with close-ups', async ({ page }) => {
  test.setTimeout(240_000);
  await render(page, 'reference', PHOTO_FRAME, RENDER_FILE);
  for (const view of CLOSE_VIEWS) {
    await render(page, view, DESKTOP_FRAME, `test-results/stage-3c-${view}.png`);
  }
  await openWorkbench(page);
  for (const part of PARTS) {
    const size = await page.evaluate(async ({ rect: [x, y, w, h], close, closeRect }) => {
      document.body.replaceChildren();
      const gap = 8;
      /* Top row: three crops of the photo frame scaled to a common width. */
      const rowWidth = 1800;
      const cell = (rowWidth - gap * 2) / 3;
      const scale = cell / w;
      const topHeight = Math.round(h * scale);
      /* Bottom row: the close-up before | after, half the row each. */
      const [cx, cy, cw, ch] = closeRect;
      const half = (rowWidth - gap) / 2;
      const closeScale = cw > 0 ? half / cw : 0;
      const bottomHeight = close === null ? 0 : Math.round(ch * closeScale) + gap;
      const canvas = document.createElement('canvas');
      canvas.width = rowWidth;
      canvas.height = topHeight + bottomHeight;
      const context = canvas.getContext('2d');
      if (context === null) {
        throw new Error('2d canvas unavailable');
      }
      context.fillStyle = '#000';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.imageSmoothingQuality = 'high';
      const draw = async (src: string, sx: number[], dx: number, dy: number, dw: number) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const [x0, y0, w0, h0] = sx as [number, number, number, number];
        context.drawImage(image, x0, y0, w0, h0, dx, dy, dw, (h0 * dw) / w0);
      };
      let left = 0;
      for (const source of ['photo.jpg', 'before.png', 'after.png']) {
        await draw(source, [x, y, w, h], left, 0, cell);
        left += cell + gap;
      }
      if (close !== null) {
        await draw(`before-${close}.png`, [cx, cy, cw, ch], 0, topHeight + gap, half);
        await draw(`after-${close}.png`, [cx, cy, cw, ch], half + gap, topHeight + gap, half);
      }
      document.body.appendChild(canvas);
      return { width: canvas.width, height: canvas.height };
    }, part);
    await page.setViewportSize(size);
    await page.locator('canvas').screenshot({ path: `docs/previews/stage-3c-${part.name}.png` });
  }
});
