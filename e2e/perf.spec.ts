import { expect, test } from '@playwright/test';
import { SCROLL_PLANS, explodedShare, holdShare } from './scroll-plan.ts';
import { studioSettled } from './stills.ts';

/**
 * Frame-rate probe for the model. Vsync and the frame-rate cap are disabled so the numbers
 * show headroom rather than the display refresh rate. The tier is locked with ?quality=,
 * so adaptive DPR does not interfere. Results go to the terminal and the test attachments;
 * hardware differs between machines, so the only assertion is that frames are produced.
 */
test.use({
  launchOptions: {
    args: [
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--disable-gpu-vsync',
      '--disable-frame-rate-limit',
    ],
  },
});

const RUNS = [
  { tier: 'high', deviceDpr: 1 },
  { tier: 'medium', deviceDpr: 1 },
  { tier: 'low', deviceDpr: 1 },
  { tier: 'high', deviceDpr: 2 },
  { tier: 'medium', deviceDpr: 2 },
  { tier: 'low', deviceDpr: 2 },
] as const;

const SETTLE_MS = 1500;
const MEASURE_MS = 5000;

interface FrameProbe {
  frames: number[];
  marks: Record<string, number>;
}

/**
 * The drive-in itself, high tier at DPR 1: every frame between the start of the drive-in
 * (data-state=intro, the loader starts to fade) and the stop (data-state=ready), then the
 * change of the studio to light (to data-studio=light), then the scene standing after it,
 * measured like the tiers below.
 */
test('fps during the drive-in and after the stop, high at DPR 1', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const probe: FrameProbe = { frames: [], marks: {} };
    Object.assign(window, { frameProbe: probe });
    const tick = (now: number): void => {
      probe.frames.push(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    /* The root element is replaced while the page is parsed: watch the whole document. */
    new MutationObserver((records) => {
      for (const record of records) {
        const target = record.target;
        const { state, studio } =
          target === document.documentElement ? document.documentElement.dataset : {};
        for (const mark of [state, studio]) {
          if (mark !== undefined && !(mark in probe.marks)) {
            probe.marks[mark] = performance.now();
          }
        }
      }
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-state', 'data-studio'],
    });
  });
  await page.goto('/?quality=high');
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  await studioSettled(page);
  await page.waitForTimeout(SETTLE_MS + MEASURE_MS + 200);
  const result = await page.evaluate(
    ({ settle, measure }) => {
      const { frames, marks } = (window as unknown as { frameProbe: FrameProbe }).frameProbe;
      const rate = (from: number, to: number): { fps: number; worstMs: number } => {
        const inside = frames.filter((time) => time >= from && time <= to);
        let worst = 0;
        for (let index = 1; index < inside.length; index += 1) {
          worst = Math.max(worst, (inside[index] ?? 0) - (inside[index - 1] ?? 0));
        }
        const first = inside[0] ?? from;
        const last = inside.at(-1) ?? to;
        return { fps: ((inside.length - 1) * 1000) / Math.max(last - first, 1), worstMs: worst };
      };
      const intro = marks.intro ?? 0;
      const ready = marks.ready ?? 0;
      const light = marks.light ?? ready;
      return {
        driveInMs: ready - intro,
        driveIn: rate(intro, ready),
        change: light > ready ? rate(ready, light) : null,
        after: rate(light + settle, light + settle + measure),
      };
    },
    { settle: SETTLE_MS, measure: MEASURE_MS },
  );
  const renderDpr = await page.locator('html').getAttribute('data-dpr');
  const report =
    `drive-in (${(result.driveInMs / 1000).toFixed(2)} s) high, device DPR 1, render DPR ${renderDpr ?? '?'}: ` +
    `${result.driveIn.fps.toFixed(1)} FPS, longest frame ${result.driveIn.worstMs.toFixed(1)} ms
` +
    (result.change === null
      ? ''
      : `the studio turns light: ${result.change.fps.toFixed(1)} FPS, longest frame ${result.change.worstMs.toFixed(1)} ms
`) +
    `after the stop: ${result.after.fps.toFixed(1)} FPS, longest frame ${result.after.worstMs.toFixed(1)} ms`;
  await test.info().attach('fps drive-in', { body: report, contentType: 'text/plain' });
  console.log(report);
  expect(result.driveIn.fps).toBeGreaterThan(0);
  expect(result.after.fps).toBeGreaterThan(0);
  await context.close();
});

test('fps per quality tier at DPR 1 and 2', async ({ browser }) => {
  test.setTimeout(180_000);
  const results: string[] = [];
  for (const { tier, deviceDpr } of RUNS) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: deviceDpr,
    });
    const page = await context.newPage();
    await page.goto(`/?quality=${tier}`);
    await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
      timeout: 45_000,
    });
    await studioSettled(page);
    await page.waitForTimeout(SETTLE_MS);
    const fps = await page.evaluate(
      (duration) =>
        new Promise<number>((resolve) => {
          let frames = 0;
          const start = performance.now();
          const tick = (now: number): void => {
            frames += 1;
            if (now - start < duration) {
              requestAnimationFrame(tick);
            } else {
              resolve((frames * 1000) / (now - start));
            }
          };
          requestAnimationFrame(tick);
        }),
      MEASURE_MS,
    );
    const renderDpr = await page.locator('html').getAttribute('data-dpr');
    results.push(
      `${tier.padEnd(6)} device DPR ${deviceDpr}  render DPR ${renderDpr ?? '?'}  ${fps.toFixed(1)} FPS`,
    );
    expect(fps).toBeGreaterThan(0);
    await context.close();
  }
  const report = results.join('\n');
  await test.info().attach('fps', { body: report, contentType: 'text/plain' });
  console.log(report);
});

/** Rate and longest frame of the frames inside [from, to], ms of the page clock. */
interface Rate {
  fps: number;
  worstMs: number;
}

/**
 * The scroll scene, high at DPR 1: the wheel runs through the whole disassembly, the
 * exploded view and the reassembly while every frame is recorded, then the ride-off and the
 * drive-in that follow it (stage 5b); then the scene stands still at its heaviest frames (a
 * part's close-up and the engine's with their shallow focus, the exploded view with every
 * part apart), measured like the tiers.
 */
test('fps while scrolling the disassembly and at its heaviest frames, high at DPR 1', async ({
  browser,
}) => {
  test.setTimeout(260_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto('/?quality=high');
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  await studioSettled(page);
  await page.waitForTimeout(SETTLE_MS);
  await page.mouse.move(720, 450);
  await page.evaluate(() => {
    const frames: number[] = [];
    const marks: Record<string, number> = {};
    Object.assign(window, { scrollFrames: frames, scrollMarks: marks });
    const tick = (now: number): void => {
      frames.push(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const root = document.documentElement;
    new MutationObserver(() => {
      const state = root.dataset.state;
      if (state !== undefined && !(state in marks)) {
        marks[state] = performance.now();
      }
    }).observe(root, { attributes: true, attributeFilter: ['data-state'] });
  });
  const from = await page.evaluate(() => performance.now());
  const started = Date.now();
  /*
   * On to the ride-off: the final screen holds the scroll until it has been up long enough
   * (src/animation/final-guard.ts), so the wheel goes on until the ride-off starts. The
   * scene stops on the exploded view and goes through the reassembly in its own time
   * (src/core/scroll.ts), so the run takes over a minute.
   */
  while (
    (await page.locator('html').getAttribute('data-state')) !== 'outro' &&
    Date.now() - started < 150_000
  ) {
    await page.mouse.wheel(0, 250);
    await page.waitForTimeout(40);
  }
  const reached = await page.locator('html').getAttribute('data-phase');
  await expect(page.locator('html')).toHaveAttribute('data-state', 'outro', { timeout: 5000 });
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', { timeout: 20_000 });
  type Run = Rate & { seconds: number };
  const { scroll, finale } = await page.evaluate((start): { scroll: Run; finale: Run } => {
    const { scrollFrames, scrollMarks } = window as unknown as {
      scrollFrames: number[];
      scrollMarks: Record<string, number>;
    };
    const rate = (from: number, to: number): Run => {
      const frames = scrollFrames.filter((time) => time >= from && time <= to);
      let worst = 0;
      for (let index = 1; index < frames.length; index += 1) {
        worst = Math.max(worst, (frames[index] ?? 0) - (frames[index - 1] ?? 0));
      }
      const span = (frames.at(-1) ?? from) - (frames[0] ?? from);
      return {
        fps: ((frames.length - 1) * 1000) / Math.max(span, 1),
        worstMs: worst,
        seconds: span / 1000,
      };
    };
    const outro = scrollMarks.outro ?? start;
    return { scroll: rate(start, outro), finale: rate(outro, scrollMarks.ready ?? outro) };
  }, from);

  const still: string[] = [];
  const plan = SCROLL_PLANS.full;
  for (const [name, at] of [
    ['tank close-up', holdShare(plan, 'tank')],
    ['engine close-up', holdShare(plan, 'starter')],
    ['exploded view', explodedShare(plan)],
  ] as const) {
    await page.goto(`/?quality=high&scrollAt=${String(at)}`);
    await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
      timeout: 45_000,
    });
    await page.waitForTimeout(SETTLE_MS);
    const fps = await page.evaluate(
      (duration) =>
        new Promise<number>((resolve) => {
          let frames = 0;
          const start = performance.now();
          const tick = (now: number): void => {
            frames += 1;
            if (now - start < duration) {
              requestAnimationFrame(tick);
            } else {
              resolve((frames * 1000) / (now - start));
            }
          };
          requestAnimationFrame(tick);
        }),
      MEASURE_MS,
    );
    still.push(`${name}: ${fps.toFixed(1)} FPS`);
  }
  const report =
    `scroll scene (${scroll.seconds.toFixed(1)} s to ${reached ?? '?'}) high, DPR 1: ` +
    `${scroll.fps.toFixed(1)} FPS, longest frame ${scroll.worstMs.toFixed(1)} ms\n` +
    `ride-off and drive-in (${finale.seconds.toFixed(1)} s): ` +
    `${finale.fps.toFixed(1)} FPS, longest frame ${finale.worstMs.toFixed(1)} ms\n` +
    still.join('\n');
  await test.info().attach('fps scroll scene', { body: report, contentType: 'text/plain' });
  console.log(report);
  expect(reached).toBe('assembled');
  expect(scroll.fps).toBeGreaterThan(0);
  expect(finale.fps).toBeGreaterThan(0);
  await context.close();
});
