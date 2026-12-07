import { expect, test, type Page } from '@playwright/test';
import { DEVICE_CONFIG } from '../src/config/device.ts';
import { DESKTOP_FRAME, READY_TIMEOUT, note } from './stills.ts';

/**
 * Stage 7b, the small points of the code review (docs/review.md, session 24): a new motion
 * setting starts the page again on it, a new window height keeps the scene on its step, and
 * a wide window does not fetch the still frame of the desktop-only notice.
 */

/** Drive-in and loading, ms, with room for slow frames. */
const READY_AFTER_INTRO = READY_TIMEOUT + 13_000;

const html = (page: Page) => page.locator('html');

async function openReady(page: Page, query = '?quality=low'): Promise<void> {
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto(`/${query}`);
  await expect(html(page)).toHaveAttribute('data-state', 'ready', {
    timeout: READY_AFTER_INTRO,
  });
}

test('a motion setting changed while the page is open starts the page again on it', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openReady(page);
  const reloaded = page.waitForEvent('load');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await reloaded;
  await expect(html(page)).toHaveAttribute('data-state', 'ready', {
    timeout: READY_AFTER_INTRO,
  });
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(
    true,
  );
});

test('a new window height keeps the scroll scene on the same part', async ({ page }) => {
  test.setTimeout(150_000);
  await openReady(page);
  /* Into the disassembly, to a part whose callout holds. */
  while ((await html(page).getAttribute('data-part')) === '') {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(1500);
  const before = await html(page).getAttribute('data-part');
  const share = (): Promise<number> =>
    page.evaluate(
      () => window.scrollY / (document.documentElement.scrollHeight - window.innerHeight),
    );
  const shareBefore = await share();

  await page.setViewportSize({ width: DESKTOP_FRAME.width, height: 700 });
  await page.waitForTimeout(600);
  await note(
    'share of the scroll before and after',
    `${String(shareBefore)} → ${String(await share())}`,
  );
  expect(Math.abs((await share()) - shareBefore)).toBeLessThan(0.002);
  await expect(html(page)).toHaveAttribute('data-part', before ?? '');

  await page.setViewportSize(DESKTOP_FRAME);
  await page.waitForTimeout(600);
  expect(Math.abs((await share()) - shareBefore)).toBeLessThan(0.002);
  await expect(html(page)).toHaveAttribute('data-part', before ?? '');
});

test('a wide window does not fetch the still frame of the notice', async ({ page }) => {
  test.setTimeout(120_000);
  const frames: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === DEVICE_CONFIG.stillFrame.src) {
      frames.push(request.url());
    }
  });
  await openReady(page);
  expect(frames).toEqual([]);
  /* Narrowed, the notice shows the frame. */
  await page.setViewportSize({ width: 900, height: DESKTOP_FRAME.height });
  await expect(page.locator('.gate__frame')).toBeVisible();
  await expect.poll(() => frames.length).toBe(1);
});
