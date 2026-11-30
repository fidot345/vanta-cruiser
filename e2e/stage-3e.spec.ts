import { expect, test, type Page } from '@playwright/test';

/**
 * Stage 3e (lower engine) checks and previews. The lower engine — crankcase, gearbox and
 * primary covers, the exhaust hanger and joints, the foot controls — no longer reads as
 * broad flat grey planes: in its close-up and in the hero view (the area marked on the
 * customer's screenshot) the share of mid-grey pixels drops and crisp detail grows, while
 * the engine bay stays out of the black. photo | before | after of the lower engine on the
 * right and on the left go to docs/previews, each with its close-ups before | after
 * underneath. "Before" is the end of stage 3d, saved before the edits
 * (stage-3e-before-*.png). Images reach the page through routed fixture URLs, so the
 * canvas work stays same-origin.
 */

const READY_TIMEOUT = 45_000;
const PHOTO_FRAME = { width: 1080, height: 1350 };
const DESKTOP_FRAME = { width: 1440, height: 900 };
const HERO_FRAME = { width: 1920, height: 1080 };

type Frame = typeof PHOTO_FRAME;
/** [x, y, width, height] in the frame of the image it crops. */
type Rect = readonly [number, number, number, number];

/** Renders the previews compare: the photo frame, the hero view and the close-ups. */
const SHOTS = {
  reference: PHOTO_FRAME,
  threeQuarter: HERO_FRAME,
  closeLowerEngine: DESKTOP_FRAME,
  closeLowerEngineLeft: DESKTOP_FRAME,
  closeEngineBay: DESKTOP_FRAME,
  closeEngineBayLeft: DESKTOP_FRAME,
} as const satisfies Record<string, Frame>;
type Shot = keyof typeof SHOTS;

interface Close {
  shot: Shot;
  /** Crop of the shot; the whole frame otherwise. */
  rect?: Rect;
}

/**
 * Per side: crop of the photo frame below the air cleaner (the photo shows the right side
 * only, so both rows start from it), then the close-ups shown before | after below it.
 */
const PHOTO_LOWER_ENGINE: Rect = [170, 714, 440, 286];
const PARTS: readonly { name: string; rect: Rect; closes: readonly Close[] }[] = [
  {
    name: 'lower-right',
    rect: PHOTO_LOWER_ENGINE,
    closes: [
      { shot: 'threeQuarter', rect: [660, 480, 560, 420] },
      { shot: 'closeLowerEngine' },
      { shot: 'closeEngineBay' },
    ],
  },
  {
    name: 'lower-left',
    rect: PHOTO_LOWER_ENGINE,
    closes: [{ shot: 'closeLowerEngineLeft' }, { shot: 'closeEngineBayLeft' }],
  },
];

/** The lower engine zone in each frame: crankcase, gearbox cover, cam cover. */
const ZONE: Readonly<Record<'closeLowerEngine' | 'threeQuarter', Rect>> = {
  closeLowerEngine: [470, 230, 540, 330],
  threeQuarter: [740, 630, 280, 220],
};

/** The engine bay as checked in stage 3d: it must not turn back into a black hole. */
const ENGINE_BAY: Readonly<Record<'reference' | 'threeQuarter', Rect>> = {
  reference: [200, 660, 340, 200],
  threeQuarter: [760, 560, 300, 260],
};

const after = (shot: Shot): string => `test-results/stage-3e-${shot}.png`;

const FIXTURES: Readonly<Record<string, string>> = {
  'photo.jpg': 'docs/reference.jpg',
  ...Object.fromEntries(
    (Object.keys(SHOTS) as Shot[]).flatMap((shot) => [
      [`before-${shot}.png`, `docs/previews/stage-3e-before-${shot}.png`],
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

interface Tones {
  /** Luma below 14 of 255. */
  dark: number;
  /** Luma 40–170: the flat grey of the old cases. */
  grey: number;
  /** Local luma range above 30 in a 3×3 neighbourhood: crisp edges and highlights. */
  edge: number;
}

/** Tone shares inside a rect of a fixture image, measured in the page. */
async function tones(page: Page, src: string, rect: Rect): Promise<Tones> {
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
      let dark = 0;
      let grey = 0;
      let edge = 0;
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
          dark += value < 14 ? 1 : 0;
          grey += value >= 40 && value <= 170 ? 1 : 0;
          edge += high - low > 30 ? 1 : 0;
        }
      }
      const count = w * h;
      return { dark: dark / count, grey: grey / count, edge: edge / count };
    },
    { src, rect },
  );
}

const percent = (value: number): string => `${(value * 100).toFixed(1)} %`;

test('the lower engine reads as detailed gloss black, not flat grey planes', async ({ page }) => {
  test.setTimeout(150_000);
  for (const shot of ['reference', 'threeQuarter', 'closeLowerEngine'] as const) {
    await render(page, shot);
  }
  await openWorkbench(page);
  for (const shot of ['closeLowerEngine', 'threeQuarter'] as const) {
    const before = await tones(page, `before-${shot}.png`, ZONE[shot]);
    const now = await tones(page, `after-${shot}.png`, ZONE[shot]);
    await test.info().attach(`lower engine zone, ${shot}`, {
      body:
        `mid-grey before ${percent(before.grey)}, after ${percent(now.grey)}; ` +
        `crisp edges before ${percent(before.edge)}, after ${percent(now.edge)}`,
      contentType: 'text/plain',
    });
    expect(now.grey).toBeLessThan(before.grey - 0.05);
    expect(now.edge).toBeGreaterThan(before.edge);
  }
  for (const shot of ['reference', 'threeQuarter'] as const) {
    const before = await tones(page, `before-${shot}.png`, ENGINE_BAY[shot]);
    const now = await tones(page, `after-${shot}.png`, ENGINE_BAY[shot]);
    await test.info().attach(`near-black share of the engine bay, ${shot}`, {
      body: `before ${percent(before.dark)}, after ${percent(now.dark)}`,
      contentType: 'text/plain',
    });
    expect(now.dark).toBeLessThan(before.dark + 0.06);
  }
});

test('photo | before | after of the lower engine, right and left, with close-ups', async ({
  page,
}) => {
  test.setTimeout(300_000);
  for (const shot of Object.keys(SHOTS) as Shot[]) {
    await render(page, shot);
  }
  await openWorkbench(page);
  for (const part of PARTS) {
    const closes = part.closes.map(({ shot, rect }) => ({
      shot,
      crop: rect ?? ([0, 0, SHOTS[shot].width, SHOTS[shot].height] as const),
    }));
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
        const rows = closes.map(({ crop }) => Math.round(crop[3] * (half / crop[2])));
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
        const draw = async (
          src: string,
          sx: readonly number[],
          dx: number,
          dy: number,
          dw: number,
        ) => {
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
        for (const [index, { shot, crop }] of closes.entries()) {
          await draw(`before-${shot}.png`, crop, 0, top, half);
          await draw(`after-${shot}.png`, crop, half + gap, top, half);
          top += (rows[index] ?? 0) + gap;
        }
        document.body.appendChild(canvas);
        return { width: canvas.width, height: canvas.height };
      },
      { rect: part.rect, closes },
    );
    await page.setViewportSize(size);
    await page.locator('canvas').screenshot({ path: `docs/previews/stage-3e-${part.name}.png` });
  }
});
