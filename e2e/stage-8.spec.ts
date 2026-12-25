import { expect, test, type Page } from '@playwright/test';
import { SCROLL_CONFIG } from '../src/config/scroll.ts';
import { SCROLL_PLANS, explodedShare } from './scroll-plan.ts';
import { DESKTOP_FRAME, READY_TIMEOUT } from './stills.ts';

/**
 * Stage 8, the scroll of the exploded view (docs/BRIEF.md, section 1, items 3 and 4):
 * turning the exploded view with the mouse never moves the scene, a burst of the wheel on
 * the way there ends on it, and the reassembly starts only on a scroll down and runs to the
 * whole bike in its own time, half a minute, never stopping halfway and never hurried.
 */

/** Drive-in and loading, ms, with room for slow frames. */
const READY_AFTER_INTRO = READY_TIMEOUT + 13_000;
const FULL = SCROLL_PLANS.full;

const html = (page: Page) => page.locator('html');
const phase = (page: Page) => html(page).getAttribute('data-phase');
/** Where the page's scroll stands, as a share of its range: where the scene is going. */
const scrollShare = (page: Page) =>
  page.evaluate(() => window.scrollY / (document.documentElement.scrollHeight - innerHeight));
const scrollPx = (page: Page) => page.evaluate(() => window.scrollY);

async function drag(page: Page, button: 'left' | 'middle', dx: number, dy: number): Promise<void> {
  const { width, height } = DESKTOP_FRAME;
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.down({ button });
  for (let i = 1; i <= 30; i += 1) {
    await page.mouse.move(width / 2 + (dx * i) / 30, height / 2 + (dy * i) / 30);
    await page.waitForTimeout(20);
  }
  await page.mouse.up({ button });
}

test('turning the exploded view leaves the scene where it stands; a notch then glides the reassembly', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=low');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_AFTER_INTRO });
  const { width, height } = DESKTOP_FRAME;
  await page.mouse.move(width / 2, height / 2);

  /* To the last step of the engine by the parts list. */
  await page.mouse.wheel(0, 100);
  const list = page.getByRole('navigation', { name: 'Parts of the bike' });
  await expect(list).toBeVisible({ timeout: 10_000 });
  await list.getByRole('button', { name: /Belt drive/ }).click();
  await expect
    .poll(() => html(page).getAttribute('data-part'), { timeout: 8000 })
    .toBe('belt-drive');
  await page.waitForTimeout(1500);

  /*
   * An impatient visitor: three notches while the scene glides on to the exploded view for
   * several seconds. The first takes it there; the others end there too, not in the
   * reassembly.
   */
  for (let i = 0; i < 3; i += 1) {
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(300);
  }
  await expect(html(page)).toHaveAttribute('data-orbit', 'on', { timeout: 15_000 });
  /* The rest of the pause, still, until the scene stands. */
  await page.waitForTimeout(5000);
  expect(await phase(page)).toBe('exploded');
  expect(await scrollShare(page)).toBeCloseTo(explodedShare(FULL), 3);

  /* Turning it: the left button, then the middle one, which would start the autoscroll. */
  const before = await scrollPx(page);
  await drag(page, 'left', 320, -120);
  await drag(page, 'left', -400, 160);
  await drag(page, 'middle', 60, 260);
  await drag(page, 'middle', -200, 200);
  await page.waitForTimeout(2500);
  expect(Math.abs((await scrollPx(page)) - before)).toBeLessThanOrEqual(1);
  expect(await phase(page)).toBe('exploded');
  await expect(html(page)).toHaveAttribute('data-orbit', 'on');

  /* A scroll down starts the reassembly; the wheel, turned all the way through it, adds nothing. */
  const { leadSeconds, partsSeconds, tailSeconds } = SCROLL_CONFIG.reassembly;
  const seconds = leadSeconds + partsSeconds + tailSeconds;
  const started = Date.now();
  while ((await phase(page)) !== 'final' && Date.now() - started < 2 * seconds * 1000) {
    if (Date.now() - started < (seconds - 5) * 1000) {
      await page.mouse.wheel(0, 100);
    }
    await page.waitForTimeout(150);
  }
  expect(await phase(page)).toBe('final');
  expect(Date.now() - started).toBeGreaterThan(seconds * 950);
  await page.waitForTimeout(2000);
  expect(await scrollShare(page)).toBeCloseTo(FULL.phases.reassemblyEnd / FULL.duration, 3);
  expect(await phase(page)).toBe('final');
});
