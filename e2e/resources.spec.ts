import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { wheelOn } from './scroll-moves.ts';
import { DESKTOP_FRAME, READY_TIMEOUT, note, studioSettled } from './stills.ts';

/**
 * Stage 6, resources. The page runs its chain without end (scroll, ride-off, drive-in, scroll
 * again), so nothing may pile up from one round to the next. After the drive-in, after one
 * round and after another it counts the live WebGL objects (created minus deleted, from the
 * context's own calls, so the build needs no hooks), the event listeners and the DOM nodes
 * after a garbage collection. The first round may make what is made once; the second must
 * add nothing.
 */

const KINDS = [
  'Buffer',
  'Texture',
  'Program',
  'Shader',
  'Framebuffer',
  'Renderbuffer',
  'VertexArray',
] as const;

const html = (page: Page) => page.locator('html');

/* The trace recorder adds nodes and listeners of its own to the page. */
test.use({ trace: 'off' });

interface Snapshot {
  webgl: Record<string, number>;
  listeners: number;
  nodes: number;
  heapMb: number;
}

/** Counts every WebGL object the page makes and deletes, from before its first script. */
async function countWebGl(page: Page): Promise<void> {
  await page.addInitScript((kinds: readonly string[]) => {
    const live: Record<string, Set<unknown>> = {};
    const proto = WebGL2RenderingContext.prototype as unknown as Record<
      string,
      (...args: unknown[]) => unknown
    >;
    for (const kind of kinds) {
      const made = new Set<unknown>();
      live[kind] = made;
      const create = proto[`create${kind}`];
      const remove = proto[`delete${kind}`];
      if (create === undefined || remove === undefined) {
        continue;
      }
      proto[`create${kind}`] = function (this: unknown, ...args: unknown[]) {
        const object = create.apply(this, args);
        if (object !== null) {
          made.add(object);
        }
        return object;
      };
      proto[`delete${kind}`] = function (this: unknown, ...args: unknown[]) {
        made.delete(args[0]);
        return remove.apply(this, args);
      };
    }
    Object.assign(window, { liveWebGl: live });
  }, KINDS);
}

async function snapshot(page: Page, cdp: CDPSession): Promise<Snapshot> {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const metric = (name: string): number => metrics.find((m) => m.name === name)?.value ?? -1;
  const webgl = await page.evaluate(() =>
    'liveWebGl' in window && typeof window.liveWebGl === 'object' && window.liveWebGl !== null
      ? Object.fromEntries(
          Object.entries(window.liveWebGl).map(([kind, set]) => [
            kind,
            set instanceof Set ? set.size : -1,
          ]),
        )
      : {},
  );
  return {
    webgl,
    listeners: metric('JSEventListeners'),
    nodes: metric('Nodes'),
    heapMb: Math.round((metric('JSHeapUsedSize') / 2 ** 20) * 10) / 10,
  };
}

/** Scrolls to the end, rides off and waits for the drive-in to bring the hero back. */
async function round(page: Page): Promise<void> {
  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  const started = Date.now();
  while ((await html(page).getAttribute('data-state')) !== 'outro') {
    expect(Date.now() - started).toBeLessThan(120_000);
    await wheelOn(page, 1200);
  }
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  await studioSettled(page);
  await page.waitForTimeout(500);
}

test('the chain of scroll, ride-off and drive-in leaves nothing behind from round to round', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await countWebGl(page);
  await page.setViewportSize(DESKTOP_FRAME);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  /* A locked tier: an adaptive switch would rightly make shadow maps and shader variants. */
  await page.goto('/?quality=low');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT + 13_000,
  });
  await studioSettled(page);
  await page.waitForTimeout(500);
  const shots: Snapshot[] = [await snapshot(page, cdp)];
  for (let i = 0; i < 2; i += 1) {
    await round(page);
    shots.push(await snapshot(page, cdp));
  }
  await note(
    'resources after the drive-in, round 1, round 2',
    shots.map((shot) => JSON.stringify(shot)).join('\n'),
  );

  const [, first, second] = shots;
  expect(first?.webgl.Program).toBeGreaterThan(0);
  expect(second?.webgl).toEqual(first?.webgl);
  expect(second?.listeners).toBe(first?.listeners);
  expect(second?.nodes).toBe(first?.nodes);
});
