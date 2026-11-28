import { expect, test } from '@playwright/test';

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
