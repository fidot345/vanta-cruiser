import { expect, test, type Page } from '@playwright/test';

/**
 * Stage 3f (lighting) checks and previews. A big soft top light over the bike, its
 * reflection and its pool on the floor make the bike read: in every view of the scenario
 * the near-black share of the bike drops, while the crisp highlights stay, the lacquer keeps
 * its deep black, the background stays black and the pool under the bike fades into the
 * dark at the edges. before | after of each view go to docs/previews (the reference view
 * with the photo first). "Before" is the end of stage 3e, saved before the edits
 * (stage-3f-before-*.png). Images reach the page through routed fixture URLs, so the
 * canvas work stays same-origin.
 */

const READY_TIMEOUT = 45_000;
const PHOTO_FRAME = { width: 1080, height: 1350 };
const DESKTOP_FRAME = { width: 1440, height: 900 };
const HERO_FRAME = { width: 1920, height: 1080 };

type Frame = typeof PHOTO_FRAME;
/** [x, y, width, height] in the frame of the image it crops. */
type Rect = readonly [number, number, number, number];

const SHOTS = {
  reference: PHOTO_FRAME,
  threeQuarter: HERO_FRAME,
  profile: DESKTOP_FRAME,
  closeLowerEngine: DESKTOP_FRAME,
  closeLowerEngineLeft: DESKTOP_FRAME,
  exploded: DESKTOP_FRAME,
} as const satisfies Record<string, Frame>;
type Shot = keyof typeof SHOTS;
const SHOT_IDS = Object.keys(SHOTS) as Shot[];

/** The bike in each frame (the floor below it left out in the close-ups). */
const BIKE: Readonly<Record<Shot, Rect>> = {
  reference: [0, 150, 1080, 960],
  threeQuarter: [560, 95, 980, 895],
  profile: [320, 185, 790, 485],
  closeLowerEngine: [0, 0, 1440, 620],
  closeLowerEngineLeft: [0, 0, 1440, 620],
  exploded: [300, 100, 900, 720],
};

/** Empty studio above the bike: it must stay black. */
const BACKGROUND: Readonly<Partial<Record<Shot, Rect>>> = {
  reference: [800, 0, 280, 300],
  threeQuarter: [0, 0, 400, 400],
  profile: [0, 0, 300, 300],
  exploded: [0, 0, 250, 250],
};

/** The tank side, lacquer with its strip highlights. */
const TANK: Readonly<Partial<Record<Shot, Rect>>> = {
  reference: [330, 455, 190, 110],
  threeQuarter: [860, 340, 170, 110],
};

/** The engine bay, as checked since stage 3d: no black hole. */
const ENGINE_BAY: Readonly<Partial<Record<Shot, Rect>>> = {
  reference: [200, 660, 340, 200],
  threeQuarter: [760, 560, 300, 260],
};

/** Profile view: the floor under the bike, between the tyres, and at both frame edges. */
const POOL = {
  centre: [560, 680, 320, 50],
  edges: [
    [0, 780, 180, 120],
    [1260, 780, 180, 120],
  ],
} as const satisfies { centre: Rect; edges: readonly Rect[] };

/** before | after previews; the reference view also shows the photo. */
const PREVIEWS: readonly { name: string; rows: readonly Shot[]; photo?: boolean }[] = [
  { name: 'reference', rows: ['reference'], photo: true },
  { name: 'hero', rows: ['threeQuarter'] },
  { name: 'profile', rows: ['profile'] },
  { name: 'lower-engine', rows: ['closeLowerEngine', 'closeLowerEngineLeft'] },
  { name: 'exploded', rows: ['exploded'] },
];

const after = (shot: Shot): string => `test-results/stage-3f-${shot}.png`;

const FIXTURES: Readonly<Record<string, string>> = {
  'photo.jpg': 'docs/reference.jpg',
  ...Object.fromEntries(
    SHOT_IDS.flatMap((shot) => [
      [`before-${shot}.png`, `docs/previews/stage-3f-before-${shot}.png`],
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
  /** Luma above 200: highlights. */
  bright: number;
  /** Local luma range above 30 in a 3×3 neighbourhood: crisp edges and highlights. */
  edge: number;
  mean: number;
  /** Luma of the darkest tenth of the pixels. */
  low: number;
}

/** Tones inside a rect of a fixture image, measured in the page. */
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
      const values: number[] = [];
      let dark = 0;
      let bright = 0;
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
          edge += high - low > 30 ? 1 : 0;
        }
      }
      const count = w * h;
      values.sort((a, b) => a - b);
      return {
        dark: dark / count,
        bright: bright / count,
        edge: edge / count,
        mean: sum / count,
        low: values[Math.floor(count / 10)] ?? 0,
      };
    },
    { src, rect },
  );
}

const percent = (value: number): string => `${(value * 100).toFixed(1)} %`;

async function note(name: string, body: string): Promise<void> {
  await test.info().attach(name, { body, contentType: 'text/plain' });
}

test('the top light brightens the bike and keeps the black gloss and the dark studio', async ({
  page,
}) => {
  test.setTimeout(240_000);
  for (const shot of SHOT_IDS) {
    await render(page, shot);
  }
  await openWorkbench(page);
  for (const shot of SHOT_IDS) {
    const before = await tones(page, `before-${shot}.png`, BIKE[shot]);
    const now = await tones(page, `after-${shot}.png`, BIKE[shot]);
    await note(
      `bike, ${shot}`,
      `near-black before ${percent(before.dark)}, after ${percent(now.dark)}; ` +
        `highlights before ${percent(before.bright)}, after ${percent(now.bright)}; ` +
        `crisp edges before ${percent(before.edge)}, after ${percent(now.edge)}`,
    );
    expect(now.dark).toBeLessThan(before.dark - 0.06);
    expect(now.bright).toBeGreaterThanOrEqual(before.bright);
    expect(now.edge).toBeGreaterThan(before.edge - 0.01);
  }
  for (const shot of SHOT_IDS) {
    const rect = BACKGROUND[shot];
    if (rect !== undefined) {
      const now = await tones(page, `after-${shot}.png`, rect);
      await note(`background, ${shot}`, `mean luma ${now.mean.toFixed(1)}`);
      expect(now.mean).toBeLessThan(3);
    }
  }
  for (const shot of SHOT_IDS) {
    const rect = TANK[shot];
    if (rect !== undefined) {
      const before = await tones(page, `before-${shot}.png`, rect);
      const now = await tones(page, `after-${shot}.png`, rect);
      await note(
        `tank lacquer, ${shot}`,
        `darkest tenth below luma ${now.low.toFixed(0)} (before ${before.low.toFixed(0)}); ` +
          `highlights before ${percent(before.bright)}, after ${percent(now.bright)}`,
      );
      expect(now.low).toBeLessThan(20);
      expect(now.bright).toBeGreaterThanOrEqual(before.bright);
    }
  }
  for (const shot of SHOT_IDS) {
    const rect = ENGINE_BAY[shot];
    if (rect !== undefined) {
      const before = await tones(page, `before-${shot}.png`, rect);
      const now = await tones(page, `after-${shot}.png`, rect);
      await note(
        `engine bay, ${shot}`,
        `near-black before ${percent(before.dark)}, after ${percent(now.dark)}`,
      );
      expect(now.dark).toBeLessThan(before.dark - 0.06);
    }
  }
  const poolBefore = await tones(page, 'before-profile.png', POOL.centre);
  const pool = await tones(page, 'after-profile.png', POOL.centre);
  const edges = await Promise.all(POOL.edges.map((rect) => tones(page, 'after-profile.png', rect)));
  const edge = Math.max(...edges.map((tone) => tone.mean));
  await note(
    'floor pool, profile',
    `under the bike before ${poolBefore.mean.toFixed(1)}, after ${pool.mean.toFixed(1)}; ` +
      `frame edges ${edge.toFixed(1)}`,
  );
  expect(pool.mean).toBeGreaterThan(poolBefore.mean + 15);
  expect(edge).toBeLessThan(30);
  expect(pool.mean).toBeGreaterThan(edge * 4);
});

test('before | after of the lit scene from every view of the scenario', async ({ page }) => {
  test.setTimeout(300_000);
  for (const shot of SHOT_IDS) {
    await render(page, shot);
  }
  await openWorkbench(page);
  for (const preview of PREVIEWS) {
    const rows = preview.rows.map((shot) => ({
      sources: [
        ...(preview.photo === true ? ['photo.jpg'] : []),
        `before-${shot}.png`,
        `after-${shot}.png`,
      ],
      frame: SHOTS[shot],
    }));
    const size = await page.evaluate(async (rows) => {
      document.body.replaceChildren();
      const gap = 8;
      const rowWidth = 1800;
      const heights = rows.map(({ sources, frame }) => {
        const cell = (rowWidth - gap * (sources.length - 1)) / sources.length;
        return Math.round(frame.height * (cell / frame.width));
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
      for (const [index, { sources }] of rows.entries()) {
        const cell = (rowWidth - gap * (sources.length - 1)) / sources.length;
        const height = heights[index] ?? 0;
        for (const [column, source] of sources.entries()) {
          const image = new Image();
          image.src = source;
          await image.decode();
          context.drawImage(image, column * (cell + gap), top, cell, height);
        }
        top += height + gap;
      }
      document.body.appendChild(canvas);
      return { width: canvas.width, height: canvas.height };
    }, rows);
    await page.setViewportSize(size);
    await page.locator('canvas').screenshot({ path: `docs/previews/stage-3f-${preview.name}.png` });
  }
});
