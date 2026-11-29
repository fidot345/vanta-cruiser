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

/** The reference view is shot in the photo's own 1080×1350 frame for a direct comparison. */
const PHOTO_FRAME = { width: 1080, height: 1350 };
const DESKTOP_FRAME = { width: 1440, height: 900 };

const PREVIEWS = [
  ['reference', 'stage-3-reference', PHOTO_FRAME],
  ['threeQuarter', 'stage-3-three-quarter', DESKTOP_FRAME],
  ['profile', 'stage-3-profile', DESKTOP_FRAME],
  ['front', 'stage-3-front', DESKTOP_FRAME],
  ['top', 'stage-3-top', DESKTOP_FRAME],
] as const;

test('bike renders from every preview angle without errors (stage 3 previews)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  for (const [view, file, frame] of PREVIEWS) {
    await page.setViewportSize(frame);
    await page.goto(`/?quality=high&view=${view}`);
    await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
      timeout: READY_TIMEOUT,
    });
    await expect(page.locator('#stage canvas')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-quality', 'high');
    await page.screenshot({ path: `docs/previews/${file}.png` });
  }
  expect(errors).toEqual([]);
});

test('reduced motion: loader skips easing and fade', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('.loader')).toHaveCSS('transition-duration', '0s');
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await expect(page.locator('.loader')).toHaveCount(0);
  await context.close();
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
