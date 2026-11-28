import { expect, test, type Page } from '@playwright/test';

const READY_TIMEOUT = 45_000;
const GATE_TEXT = 'This experience is built for desktop. Please open it on a laptop or PC.';

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  return errors;
}

/** Average FPS over `durationMs`, counted with requestAnimationFrame inside the page. */
async function measureFps(page: Page, durationMs: number): Promise<number> {
  return page.evaluate(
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
    durationMs,
  );
}

test('loader shows IGNITION and a copper progress line', async ({ page }) => {
  await page.goto('/');
  const loader = page.locator('.loader');
  await expect(loader.locator('.loader__label')).toHaveText(/ignition/i);
  await expect(loader.locator('[role="progressbar"]')).toBeAttached();
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await expect(loader).toHaveCount(0);
});

test('desktop scene renders without errors (stage 1 preview)', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/?quality=high');
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await expect(page.locator('#stage canvas')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-quality', 'high');

  const fps = await measureFps(page, 3000);
  test.info().annotations.push({ type: 'fps', description: fps.toFixed(1) });

  await page.screenshot({ path: 'docs/previews/stage-1-scene.png' });
  expect(errors).toEqual([]);
});

test('adaptive quality publishes its state', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await expect(page.locator('html')).toHaveAttribute('data-quality', /^(high|medium|low)$/);
  await expect(page.locator('html')).toHaveAttribute('data-dpr', /^\d+(\.\d+)?$/);
});

test.describe('desktop-only gate', () => {
  test('narrow window: no WebGL, gate message', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-state', 'gated');
    await expect(page.getByText(GATE_TEXT)).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
  });

  test('touch-only device: no WebGL, gate message', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 1024 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-state', 'gated');
    await expect(page.getByText(GATE_TEXT)).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
    await page.screenshot({ path: 'docs/previews/stage-1-mobile-gate.png' });
    await context.close();
  });
});
