import { expect, type Page } from '@playwright/test';
import { DESKTOP_FRAME } from './stills.ts';

/** Moves through the scroll scene shared by the stage specs, all of them real input. */

const html = (page: Page) => page.locator('html');
const phase = (page: Page) => html(page).getAttribute('data-phase');

/** From the hero to the exploded view at rest: the last part by the parts list, then a notch. */
export async function toExploded(page: Page): Promise<void> {
  await toLastPart(page);
  await page.mouse.wheel(0, 100);
  await expect(html(page)).toHaveAttribute('data-orbit', 'on', { timeout: 15_000 });
  /* The scene goes on through the still frames of the pause to the middle of it. */
  await page.waitForTimeout(4500);
  expect(await phase(page)).toBe('exploded');
}

/** From the hero to the last part of the disassembly, by the parts list. */
export async function toLastPart(page: Page): Promise<void> {
  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  await page.mouse.wheel(0, 100);
  const list = page.getByRole('navigation', { name: 'Parts of the bike' });
  await expect(list).toBeVisible({ timeout: 10_000 });
  await list.getByRole('button', { name: /Belt drive/ }).click();
  await expect(html(page)).toHaveAttribute('data-part', 'belt-drive', { timeout: 8000 });
  await page.waitForTimeout(1500);
}

/**
 * One move of the wheel towards the ride-off, for the tests of what comes after it. By the
 * wheel the reassembly takes half a minute (e2e/stage-8.spec.ts and smoke.spec.ts wait for it);
 * here the End key runs through it.
 */
export async function wheelOn(page: Page, deltaY: number): Promise<void> {
  if ((await phase(page)) === 'exploded') {
    await page.keyboard.press('End');
    await expect.poll(() => phase(page), { timeout: 15_000 }).toMatch(/^(final|assembled)$/);
    return;
  }
  await page.mouse.wheel(0, deltaY);
  await page.waitForTimeout(60);
}
