import { expect, test, type Page } from '@playwright/test';
import { COPY } from '../src/data/copy.ts';
import { DESKTOP_FRAME } from './stills.ts';

/**
 * Smoke run in every browser of playwright.config.ts (Chromium, Firefox, WebKit for Safari):
 * the page loads, the drive-in ends, the scroll takes the bike apart and back to the final
 * screen with the contacts, the ride-off and the drive-in bring the hero back, and nothing
 * on the way throws or logs an error. No pixels are compared: the renderers differ.
 */

/** Loading and the drive-in in a browser without a GPU process of its own, ms. */
const READY_TIMEOUT = 120_000;

const html = (page: Page) => page.locator('html');
const finalScreen = (page: Page) => page.locator('.final');

test('loads, scrolls to the final screen and rides off without errors', async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=low');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await expect(page.locator('#stage canvas')).toBeVisible();
  await expect(page.getByRole('heading', { name: COPY.hero.title })).toBeVisible();

  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  const started = Date.now();
  while (
    (await finalScreen(page).evaluate((element) => (element as HTMLElement).inert)) &&
    Date.now() - started < 240_000
  ) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(100);
  }
  await expect(page.getByRole('heading', { name: COPY.final.title })).toBeVisible();
  await expect(
    page.locator('.final').getByRole('link', { name: COPY.final.upwork.label }),
  ).toBeVisible();
  /*
   * For a look by eye in the report: the renderers differ, nothing is compared. In WebKit the
   * screenshot itself adds a <style> to the page (Playwright syncs the animations so), which
   * the site's CSP rightly refuses: that one message, logged during the shot, is not the site's.
   */
  const beforeShot = errors.length;
  await page.screenshot({ path: test.info().outputPath('final.png') });
  errors.splice(
    beforeShot,
    errors.length - beforeShot,
    ...errors.slice(beforeShot).filter((text) => !text.startsWith('Refused to apply a stylesheet')),
  );

  /* The final screen holds the scroll a moment, then the ride-off and the drive-in follow. */
  while (
    (await html(page).getAttribute('data-state')) !== 'outro' &&
    Date.now() - started < 300_000
  ) {
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(100);
  }
  await expect(html(page)).toHaveAttribute('data-state', 'outro');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await expect(page.getByRole('heading', { name: COPY.hero.title })).toBeVisible();
  expect(errors).toEqual([]);
});
