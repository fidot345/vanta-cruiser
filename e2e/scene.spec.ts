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

/** Every named view renders; the stage 3e previews are saved for the customer. */
const VIEWS = [
  ['reference', PHOTO_FRAME, 'stage-3e-reference'],
  ['exploded', DESKTOP_FRAME, 'stage-3e-exploded'],
  ['profile', DESKTOP_FRAME, 'stage-3e-profile'],
  ['threeQuarter', DESKTOP_FRAME, null],
  ['front', DESKTOP_FRAME, null],
  ['top', DESKTOP_FRAME, null],
  ['closeExhaust', DESKTOP_FRAME, null],
  ['closeRear', DESKTOP_FRAME, null],
  ['closeTank', DESKTOP_FRAME, null],
  ['closeEngine', DESKTOP_FRAME, null],
  ['closeEngineLeft', DESKTOP_FRAME, null],
  ['closeEngineBay', DESKTOP_FRAME, null],
  ['closeEngineBayLeft', DESKTOP_FRAME, null],
  ['closeSideCover', DESKTOP_FRAME, null],
  ['closeTankSide', DESKTOP_FRAME, null],
  ['closeSeatLeft', DESKTOP_FRAME, null],
  ['closeSeatRear', DESKTOP_FRAME, null],
  ['closeLowerEngine', DESKTOP_FRAME, null],
  ['closeLowerEngineLeft', DESKTOP_FRAME, null],
] as const;

test('bike renders from every view without errors (stage 3e previews)', async ({ page }) => {
  test.setTimeout(360_000);
  const errors = collectErrors(page);
  for (const [view, frame, file] of VIEWS) {
    await page.setViewportSize(frame);
    await page.goto(`/?quality=high&view=${view}`);
    await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
      timeout: READY_TIMEOUT,
    });
    await expect(page.locator('#stage canvas')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-quality', 'high');
    if (file !== null) {
      await page.screenshot({ path: `docs/previews/${file}.png` });
    }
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
