import { expect, test, type Page } from '@playwright/test';
import { COPY } from '../src/data/copy.ts';
import {
  DESKTOP_FRAME,
  HERO_FRAME,
  READY_TIMEOUT,
  openWorkbench,
  saveSheet,
  studioSettled,
} from './stills.ts';

/**
 * Stage 4, drive-in: the scroll stays locked while the bike drives in and unlocks when it
 * has stopped, the hero text and the pulsing scroll hint appear, the reduced-motion variant
 * is a short fade-up. Previews: darkness, the headlight flash, half-way, the stop in the
 * 3/4 hero view (docs/previews/stage-4-*.png).
 */

/** Full drive-in length (INTRO_CONFIG.full.duration), ms, with room for slow frames. */
const DRIVE_IN_MS = 4300;

const scrollY = (page: Page): Promise<number> => page.evaluate(() => window.scrollY);

test('the scroll is locked during the drive-in and free after it; the hint appears', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=high');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-state', 'intro', { timeout: READY_TIMEOUT });
  const hint = page.locator('.hero__hint');
  const title = page.getByRole('heading', { name: 'Vanta Cruiser' });
  await expect(hint).toBeHidden();
  await expect(title).toBeHidden();

  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  await page.mouse.wheel(0, 1600);
  await page.keyboard.press('PageDown');
  await page.keyboard.press('Space');
  await page.keyboard.press('End');
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
  expect(await scrollY(page)).toBe(0);
  await expect(html).toHaveAttribute('data-scroll', 'locked');
  await expect(html).toHaveAttribute('data-state', 'intro');

  await expect(html).toHaveAttribute('data-state', 'ready', { timeout: DRIVE_IN_MS * 3 });
  await expect(html).toHaveAttribute('data-scroll', 'free');
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('Scroll to disassemble');
  await expect(hint).toHaveCSS('opacity', '1');
  await expect(page.locator('.hero__hint-pulse')).toHaveCSS('animation-name', 'hero-hint-pulse');
  await expect(title).toBeVisible();
  /* The hero's byline: the final screen carries the author's name too, hidden until then. */
  const byline = page.locator('.hero__author');
  await expect(byline).toBeVisible();
  await expect(byline).toHaveText(COPY.hero.byline);

  await page.mouse.wheel(0, 1600);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
});

test('reduced motion: a short fade-up without the roll-in, then the scroll unlocks', async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: DESKTOP_FRAME });
  const page = await context.newPage();
  await page.goto('/?quality=high');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-state', 'intro', { timeout: READY_TIMEOUT });
  const started = Date.now();
  await page.mouse.wheel(0, 1600);
  expect(await scrollY(page)).toBe(0);
  await expect(html).toHaveAttribute('data-state', 'ready', { timeout: DRIVE_IN_MS * 3 });
  expect(Date.now() - started).toBeLessThan(DRIVE_IN_MS);
  await expect(html).toHaveAttribute('data-scroll', 'free');
  await expect(page.locator('.hero__hint')).toBeVisible();
  await expect(page.locator('.hero__hint-pulse')).toHaveCSS('animation-name', 'none');
  await context.close();
});

test('named views are stills of the rest scene: no drive-in, no hero text', async ({ page }) => {
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=high&view=threeQuarter');
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT,
  });
  await expect(page.locator('.hero')).toHaveCount(0);
});

/** Frozen frames of the drive-in, s (?introAt=), and the stop after a full run. */
const FROZEN = [
  ['dark', 0.6],
  ['flash', 0.84],
  ['midway', 1.6],
] as const;
const still = (name: string): string => `docs/previews/stage-4-${name}.png`;

test('previews: darkness, the headlight flash, half-way, the stop in the 3/4 view', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize(HERO_FRAME);
  for (const [name, at] of FROZEN) {
    await page.goto(`/?quality=high&introAt=${at}`);
    await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
      timeout: READY_TIMEOUT,
    });
    await page.screenshot({ path: still(name) });
  }
  await page.goto('/?quality=high');
  await expect(page.locator('html')).toHaveAttribute('data-state', 'ready', {
    timeout: READY_TIMEOUT + DRIVE_IN_MS * 3,
  });
  await studioSettled(page);
  await page.locator('.hero__hint-pulse').evaluate((element) => {
    element.getAnimations().forEach((animation) => {
      animation.pause();
      animation.currentTime = 0;
    });
  });
  await page.screenshot({ path: still('stop') });

  const names = [...FROZEN.map(([name]) => name), 'stop'];
  await openWorkbench(page, Object.fromEntries(names.map((name) => [`${name}.png`, still(name)])));
  await saveSheet(
    page,
    [
      { sources: ['dark.png', 'flash.png'], frame: HERO_FRAME },
      { sources: ['midway.png', 'stop.png'], frame: HERO_FRAME },
    ],
    still('drive-in'),
  );
});
