import { expect, test, type Page } from '@playwright/test';
import { SCROLL_PLANS, explodedShare, holdShare, reassemblyShare } from './scroll-plan.ts';
import { DESKTOP_FRAME, HERO_FRAME, READY_TIMEOUT, openWorkbench, saveSheet } from './stills.ts';

/**
 * Stage 5, the scroll scene: after the drive-in the wheel takes the bike apart layer by
 * layer with a callout per part and the parts list on the right, the list jumps to a part,
 * the exploded view turns with the mouse and springs back, and scrolling back up shows the
 * hero again. The overlay's drawings are painted unseen while the scene loads. Previews:
 * stills of the scene at shares of its scroll (?scrollAt=), saved to
 * docs/previews/stage-5-*.png with a contact sheet.
 */

/** Drive-in and loading, ms, with room for slow frames. */
const READY_AFTER_INTRO = READY_TIMEOUT + 13_000;

const html = (page: Page) => page.locator('html');
const phase = (page: Page) => html(page).getAttribute('data-phase');
const part = (page: Page) => html(page).getAttribute('data-part');

async function openStill(page: Page, at: number): Promise<void> {
  await page.goto(`/?quality=high&scrollAt=${String(at)}`);
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

test('the wheel takes the bike apart with callouts and the list; scrolling up shows the hero', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=high');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_AFTER_INTRO });
  await expect(html(page)).toHaveAttribute('data-phase', 'hero');
  const list = page.getByRole('navigation', { name: 'Parts of the bike' });
  await expect(list).toBeHidden();
  const title = page.getByRole('heading', { name: 'Vanta Cruiser' });
  await expect(title).toBeVisible();

  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  /* To the front wheel's callout: a screen of scroll is a screen of the scene. */
  const wheel = SCROLL_PLANS.full.steps[0]?.hold ?? 0;
  await page.mouse.wheel(0, Math.round(wheel * DESKTOP_FRAME.height));
  await expect.poll(() => phase(page)).toBe('disassembly');
  await expect.poll(() => part(page)).toBe('wheel-front');
  await expect(list).toBeVisible();
  await expect(title).toBeHidden();
  await expect(list.locator('li')).toHaveCount(35);
  const current = list.locator('[aria-current="step"]');
  await expect(current).toHaveCount(1);
  await expect(current).toContainText('Front wheel');
  const callout = page.locator('.callout').filter({ hasText: 'Front wheel' });
  await expect(callout).toBeVisible();
  await expect(callout).toContainText('01 / 35');
  await expect(callout.locator('li')).toHaveCount(3);

  await list.getByRole('button', { name: /Engine block/ }).click();
  await expect.poll(() => part(page), { timeout: 5000 }).toBe('engine-block');
  await expect(current).toContainText('Engine block');
  await expect(page.locator('.callout').filter({ hasText: 'Engine block' })).toBeVisible();

  /* By the wheel the parts go home one step at a time (stage-17.spec.ts); Home goes at once. */
  await page.keyboard.press('Home');
  await expect.poll(() => phase(page), { timeout: 8000 }).toBe('hero');
  await expect(title).toBeVisible();
  await expect(list).toBeHidden();
});

/**
 * src/ui/raster-prime.ts: the list's shade and a leader line are drawn over the loader while
 * the scene loads, so the browser builds their GPU pipelines before the first scroll. They
 * must not show: the corner they sit in stays the loader's black, and they are gone after.
 *
 * The loading is held while the shot is taken: the scene waits for the font before it builds
 * (src/app.ts), and the font is served only after the shot, so the overlay is still there
 * however fast the rest loads. Playwright's own screenshot waits for the fonts, so the shot
 * comes from the DevTools protocol.
 */
test('the overlay is painted unseen under the loader and removed once loaded', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(DESKTOP_FRAME);
  let releaseFont: () => void = () => undefined;
  const fontHeld = new Promise<void>((resolve) => {
    releaseFont = resolve;
  });
  await page.route('**/fonts/ArchivoVariable-latin.woff2', async (route) => {
    await fontHeld;
    await route.continue();
  });
  await page.goto('/?quality=high', { waitUntil: 'domcontentloaded' });
  const prime = page.locator('.raster-prime');
  await expect(prime).toBeAttached({ timeout: READY_TIMEOUT });
  await expect(html(page)).toHaveAttribute('data-state', 'loading');
  const box = await prime.boundingBox();
  expect(box).not.toBeNull();
  /* Two frames for the overlay to be painted. */
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width: (box?.width ?? 0) + 8, height: (box?.height ?? 0) + 8, scale: 1 },
  });
  /* Still loading after the shot: it shows the overlay over the loader, not the scene. */
  await expect(prime).toBeAttached();
  await expect(page.locator('.loader')).toBeVisible();
  await expect(html(page)).toHaveAttribute('data-state', 'loading');
  releaseFont();
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_AFTER_INTRO });
  await expect(prime).toHaveCount(0);

  await openWorkbench(page, {});
  /* Largest difference of any channel from the loader's black, #050505. */
  const spread = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (context === null) {
      throw new Error('2d canvas unavailable');
    }
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let worst = 0;
    for (let k = 0; k < data.length; k += 4) {
      for (let c = 0; c < 3; c += 1) {
        worst = Math.max(worst, Math.abs((data[k + c] ?? 0) - 5));
      }
    }
    return worst;
  }, data);
  expect(spread).toBeLessThanOrEqual(2);
});

test('the exploded view turns with a drag and springs back on release', async ({ page }) => {
  await page.setViewportSize(DESKTOP_FRAME);
  await openStill(page, explodedShare(SCROLL_PLANS.full));
  await expect(html(page)).toHaveAttribute('data-phase', 'exploded');
  await expect(html(page)).toHaveAttribute('data-orbit', 'on');
  await expect(page.locator('.orbit-hint')).toBeVisible();
  const shots = test.info().outputPath.bind(test.info());
  await page.screenshot({ path: shots('rest.png') });

  const { width, height } = DESKTOP_FRAME;
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.down();
  await page.mouse.move(width / 2 + 300, height / 2 - 120, { steps: 12 });
  await expect(html(page)).toHaveAttribute('data-orbit', 'drag');
  await page.waitForTimeout(600);
  await page.screenshot({ path: shots('turned.png') });
  await page.mouse.up();
  await expect(html(page)).toHaveAttribute('data-orbit', 'on');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: shots('back.png') });

  await openWorkbench(page, {
    'rest.png': shots('rest.png'),
    'turned.png': shots('turned.png'),
    'back.png': shots('back.png'),
  });
  /* Mean luma difference of small, smoothed copies: the film grain averages out. */
  const [turned, back] = await page.evaluate(async () => {
    const lumas = async (src: string): Promise<number[]> => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 100;
      const context = canvas.getContext('2d');
      if (context === null) {
        throw new Error('2d canvas unavailable');
      }
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const values: number[] = [];
      for (let k = 0; k < data.length; k += 4) {
        values.push(
          0.2126 * (data[k] ?? 0) + 0.7152 * (data[k + 1] ?? 0) + 0.0722 * (data[k + 2] ?? 0),
        );
      }
      return values;
    };
    const [rest, turned, back] = await Promise.all(
      ['rest.png', 'turned.png', 'back.png'].map((name) => lumas(`/__fixtures__/${name}`)),
    );
    const diff = (a: number[], b: number[] = []): number =>
      a.reduce((sum, value, i) => sum + Math.abs(value - (b[i] ?? 0)), 0) / a.length;
    return [diff(rest ?? [], turned), diff(rest ?? [], back)];
  });
  expect(turned).toBeGreaterThan(2);
  expect(back).toBeLessThan(turned / 4);
});

test('reduced motion: a straight dolly, no mouse orbit', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: DESKTOP_FRAME });
  const page = await context.newPage();
  await openStill(page, explodedShare(SCROLL_PLANS.reduced));
  await expect(html(page)).toHaveAttribute('data-phase', 'exploded');
  await expect(html(page)).toHaveAttribute('data-orbit', 'off');
  await expect(page.locator('.orbit-hint')).toBeHidden();
  await page.screenshot({ path: still('reduced-exploded') });
  await openStill(page, holdShare(SCROLL_PLANS.reduced, 'cylinder-heads'));
  await expect(html(page)).toHaveAttribute('data-phase', 'disassembly');
  await page.screenshot({ path: still('reduced-engine') });
  await context.close();
});

/** Stills of the scroll scene: name and share of the scroll (the parts of stage 5's stills). */
const FULL = SCROLL_PLANS.full;
const STILLS = [
  ['hero', 0],
  ['wheels', holdShare(FULL, 'wheel-front')],
  ['tank', holdShare(FULL, 'tank')],
  ['handlebar', holdShare(FULL, 'handlebar')],
  ['exhaust', holdShare(FULL, 'exhaust-headers')],
  ['fork', holdShare(FULL, 'fork')],
  ['chassis', holdShare(FULL, 'fender-rear')],
  ['engine-in', holdShare(FULL, 'cylinder-heads')],
  ['engine', holdShare(FULL, 'starter')],
  ['exploded', explodedShare(FULL)],
  ['reassembly', reassemblyShare(FULL)],
  ['assembled', 1],
] as const;
function still(name: string): string {
  return `docs/previews/stage-5-${name}.png`;
}

test('previews: the steps of the disassembly, the exploded view, the reassembly', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize(HERO_FRAME);
  for (const [name, at] of STILLS) {
    await openStill(page, at);
    await page.screenshot({ path: still(name) });
  }
  const names = STILLS.map(([name]) => name);
  await openWorkbench(page, Object.fromEntries(names.map((name) => [`${name}.png`, still(name)])));
  const rows: string[][] = [];
  for (let i = 0; i < names.length; i += 3) {
    rows.push(names.slice(i, i + 3).map((name) => `${name}.png`));
  }
  await saveSheet(
    page,
    rows.map((sources) => ({ sources, frame: HERO_FRAME })),
    still('sheet'),
  );
});
