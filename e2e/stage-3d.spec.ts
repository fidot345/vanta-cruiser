import { expect, test, type Page } from '@playwright/test';

/**
 * Stage 3d (polish) checks and previews. The engine bay no longer reads as a black hole in
 * the photo's own frame (?view=reference at 1080×1350) and in the hero view, and
 * photo | before | after comparisons of each reworked area go to docs/previews, each with
 * its close-ups before | after underneath. "Before" is the end of stage 3c, saved before
 * the edits (stage-3d-before-*.png). Images reach the page through routed fixture URLs, so
 * the canvas work stays same-origin.
 */

const READY_TIMEOUT = 45_000;
const PHOTO_FRAME = { width: 1080, height: 1350 };
const DESKTOP_FRAME = { width: 1440, height: 900 };
const HERO_FRAME = { width: 1920, height: 1080 };

type Frame = typeof PHOTO_FRAME;
/** [x, y, width, height] in the frame of the image it crops. */
type Rect = readonly [number, number, number, number];

/** Renders the previews compare: the photo frame, the close-ups and the hero view. */
const SHOTS = {
  reference: PHOTO_FRAME,
  closeEngineBay: DESKTOP_FRAME,
  closeEngineBayLeft: DESKTOP_FRAME,
  closeSideCover: DESKTOP_FRAME,
  closeTankSide: DESKTOP_FRAME,
  closeTank: DESKTOP_FRAME,
  closeSeatLeft: DESKTOP_FRAME,
  closeSeatRear: DESKTOP_FRAME,
  threeQuarter: HERO_FRAME,
} as const satisfies Record<string, Frame>;
type Shot = keyof typeof SHOTS;

/** Per area: crop of the photo frame, then the close-ups shown before | after below it. */
const PARTS: readonly { name: string; rect: Rect; closes: readonly Shot[] }[] = [
  { name: 'engine-right', rect: [150, 560, 520, 420], closes: ['closeEngineBay'] },
  { name: 'engine-left', rect: [150, 560, 520, 420], closes: ['closeEngineBayLeft'] },
  { name: 'tank', rect: [290, 410, 340, 240], closes: ['closeTankSide', 'closeTank'] },
  { name: 'side-cover', rect: [130, 590, 320, 230], closes: ['closeSideCover'] },
  { name: 'seat-frame', rect: [0, 540, 420, 300], closes: ['closeSeatLeft', 'closeSeatRear'] },
  { name: 'overall', rect: [0, 0, 1080, 1350], closes: ['threeQuarter'] },
];

/**
 * The lower engine in each frame: crankcase, cam cover, the lower ends of the cylinders
 * and the headers (the area marked on the customer's screenshot).
 */
const ENGINE_BAY: Readonly<Record<'reference' | 'threeQuarter', Rect>> = {
  reference: [200, 660, 340, 200],
  threeQuarter: [760, 560, 300, 260],
};

const after = (shot: Shot): string => `test-results/stage-3d-${shot}.png`;

const FIXTURES: Readonly<Record<string, string>> = {
  'photo.jpg': 'docs/reference.jpg',
  ...Object.fromEntries(
    (Object.keys(SHOTS) as Shot[]).flatMap((shot) => [
      [`before-${shot}.png`, `docs/previews/stage-3d-before-${shot}.png`],
      [`after-${shot}.png`, after(shot)],
    ]),
  ),
};

async function render(page: Page, shot: Shot): Promise<void> {
  await page.setViewportSize(SHOTS[shot]);
  await page.goto(`/?quality=high&view=${shot}`);
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await page.screenshot({ path: after(shot) });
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

test('the engine bay is lit and detailed, not a black hole', async ({ page }) => {
  test.setTimeout(120_000);
  for (const shot of ['reference', 'threeQuarter'] as const) {
    await render(page, shot);
  }
  await openWorkbench(page);
  for (const shot of ['reference', 'threeQuarter'] as const) {
    const [before, now] = await page.evaluate(
      async ({ shot, rect }) => {
        /* Share of near-black pixels (luma below 14 of 255) inside the rect. */
        const darkShare = async (src: string): Promise<number> => {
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
          const data = context.getImageData(x, y, w, h).data;
          let dark = 0;
          for (let i = 0; i < data.length; i += 4) {
            const luma =
              0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0);
            if (luma < 14) {
              dark += 1;
            }
          }
          return dark / (data.length / 4);
        };
        return Promise.all([darkShare(`before-${shot}.png`), darkShare(`after-${shot}.png`)]);
      },
      { shot, rect: ENGINE_BAY[shot] },
    );
    await test.info().attach(`near-black share of the engine bay, ${shot}`, {
      body: `before ${(before * 100).toFixed(1)} %, after ${(now * 100).toFixed(1)} %`,
      contentType: 'text/plain',
    });
    expect(now).toBeLessThan(before - 0.12);
  }
});

test('photo | before | after of the reworked areas, with close-ups', async ({ page }) => {
  test.setTimeout(300_000);
  for (const shot of Object.keys(SHOTS) as Shot[]) {
    await render(page, shot);
  }
  await openWorkbench(page);
  for (const part of PARTS) {
    const closes = part.closes.map((shot) => ({ shot, frame: SHOTS[shot] }));
    const size = await page.evaluate(
      async ({ rect: [x, y, w, h], closes }) => {
        document.body.replaceChildren();
        const gap = 8;
        /* Top row: three crops of the photo frame scaled to a common width. */
        const rowWidth = 1800;
        const cell = (rowWidth - gap * 2) / 3;
        const topHeight = Math.round(h * (cell / w));
        /* Below: each close-up before | after, half the row each. */
        const half = (rowWidth - gap) / 2;
        const rows = closes.map(({ frame }) => Math.round(frame.height * (half / frame.width)));
        const canvas = document.createElement('canvas');
        canvas.width = rowWidth;
        canvas.height = topHeight + rows.reduce((sum, height) => sum + height + gap, 0);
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
        for (const source of ['photo.jpg', 'before-reference.png', 'after-reference.png']) {
          await draw(source, [x, y, w, h], left, 0, cell);
          left += cell + gap;
        }
        let top = topHeight + gap;
        for (const [index, { shot, frame }] of closes.entries()) {
          const full = [0, 0, frame.width, frame.height];
          await draw(`before-${shot}.png`, full, 0, top, half);
          await draw(`after-${shot}.png`, full, half + gap, top, half);
          top += (rows[index] ?? 0) + gap;
        }
        document.body.appendChild(canvas);
        return { width: canvas.width, height: canvas.height };
      },
      { rect: part.rect, closes },
    );
    await page.setViewportSize(size);
    await page.locator('canvas').screenshot({ path: `docs/previews/stage-3d-${part.name}.png` });
  }
});
