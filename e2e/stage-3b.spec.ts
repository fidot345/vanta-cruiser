import { expect, test, type Page } from '@playwright/test';

/**
 * Stage 3b checks in the photo's own frame (?view=reference at 1080×1350): the assembled
 * bike still matches the end of stage 3 outside the customer's edits, and photo | render
 * comparisons of the bar, the mirrors and the lower fairing go to docs/previews.
 * Images reach the page through routed fixture URLs, so the canvas work stays same-origin.
 */

const READY_TIMEOUT = 45_000;
const PHOTO_FRAME = { width: 1080, height: 1350 };
const RENDER_FILE = 'test-results/stage-3b-reference-render.png';

/** [x, y, width, height] in the 1080×1350 frame. */
type Rect = readonly [number, number, number, number];

/**
 * Regions the customer asked to change (bar, controls and mirrors; the lower fairing and
 * its reflection; the seat stitching) plus the bar cables that now run inside the bar.
 */
const EDITED: readonly Rect[] = [
  [230, 140, 570, 265],
  [665, 400, 110, 260],
  [500, 530, 50, 40],
  [480, 640, 200, 410],
  [140, 565, 135, 40],
];

/** Zoomed crops of the same frame for the photo | render comparisons. */
const COMPARISONS: readonly { name: string; rect: Rect; scale: number }[] = [
  { name: 'handlebar', rect: [440, 130, 330, 290], scale: 2 },
  { name: 'mirrors', rect: [235, 170, 520, 250], scale: 1.6 },
  { name: 'lower-fairing', rect: [440, 600, 260, 440], scale: 1.6 },
];

const FIXTURES: Readonly<Record<string, string>> = {
  'photo.jpg': 'docs/reference.jpg',
  'stage-3.png': 'docs/previews/stage-3-reference.png',
  'render.png': RENDER_FILE,
};

async function renderReference(page: Page): Promise<void> {
  await page.setViewportSize(PHOTO_FRAME);
  await page.goto('/?quality=high&view=reference');
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await page.screenshot({ path: RENDER_FILE });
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

test('assembled bike matches stage 3 outside the customer edits', async ({ page }) => {
  test.setTimeout(120_000);
  await renderReference(page);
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
    const [a, b] = await Promise.all([pixels('stage-3.png'), pixels('render.png')]);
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
  await test.info().attach('changed outside the edits, %', {
    body: outside.toFixed(3),
    contentType: 'text/plain',
  });
  /* Film grain differs per frame; the new hidden details stay well under this. */
  expect(outside).toBeLessThan(0.6);
});

test('photo | render comparisons of the bar, mirrors and lower fairing', async ({ page }) => {
  test.setTimeout(120_000);
  await renderReference(page);
  await openWorkbench(page);
  for (const { name, rect, scale } of COMPARISONS) {
    const size = await page.evaluate(
      async ({ rect: [x, y, w, h], scale: zoom }) => {
        document.body.replaceChildren();
        const gap = 8;
        const canvas = document.createElement('canvas');
        canvas.width = w * zoom * 2 + gap;
        canvas.height = h * zoom;
        const context = canvas.getContext('2d');
        if (context === null) {
          throw new Error('2d canvas unavailable');
        }
        context.fillStyle = '#000';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.imageSmoothingQuality = 'high';
        let left = 0;
        for (const source of ['photo.jpg', 'render.png']) {
          const image = new Image();
          image.src = source;
          await image.decode();
          context.drawImage(image, x, y, w, h, left, 0, w * zoom, h * zoom);
          left += w * zoom + gap;
        }
        document.body.appendChild(canvas);
        return { width: canvas.width, height: canvas.height };
      },
      { rect, scale },
    );
    await page.setViewportSize(size);
    await page.locator('canvas').screenshot({ path: `docs/previews/stage-3b-compare-${name}.png` });
  }
});
