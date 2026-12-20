import { expect, test, type Page } from '@playwright/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA_CONFIG, type Point3 } from '../src/config/camera.ts';
import { DISASSEMBLY_CONFIG, type OrbitKey } from '../src/config/disassembly.ts';
import { AUTHOR, COPY } from '../src/data/copy.ts';
import { SCROLL_PLANS, finalShare } from './scroll-plan.ts';
import {
  DESKTOP_FRAME,
  HERO_FRAME,
  OBSIDIAN_ONLY,
  OBSIDIAN_STUDIO,
  READY_TIMEOUT,
  expectStudio,
  luma,
  meanColour,
  note,
  openWorkbench,
  pixels,
  rgbText,
  saveSheet,
  tokenColour,
  type Frame,
  type Rect,
} from './stills.ts';

/**
 * Stage 6, the final screen (BRIEF section 1 item 5): once the bike is whole and the headlight
 * has flashed, the scroll turns the camera to the bike in profile, dims the light and shows
 * "Let's build something" in the middle of the frame with the author's name and the Upwork
 * button; after a screen it all returns to the hero scene and the ride-off chain of stage 5b
 * starts there (its own test is in stage-5b.spec.ts). Reduced motion: a straight
 * dolly back instead of the orbit. Previews in docs/previews/stage-6-*.png.
 */

const FULL = SCROLL_PLANS.full;
const REDUCED = SCROLL_PLANS.reduced;
/** Drive-in and loading, ms, with room for slow frames. */
const READY_AFTER_INTRO = READY_TIMEOUT + 13_000;

const html = (page: Page) => page.locator('html');
const phase = (page: Page) => html(page).getAttribute('data-phase');
const finalScreen = (page: Page) => page.locator('.final');
const nextFrames = (page: Page) =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );

const share = (time: number, duration: number): string => String(time / duration);

/** Stills of the end of the scroll scene, 1920 × 1080: shares of the scroll. */
const SEQUENCE = {
  /* The bike whole, the flash over: the last frame of the reassembly. */
  assembled: share(FULL.phases.reassemblyEnd, FULL.duration),
  turning: share(FULL.phases.reassemblyEnd + 0.6, FULL.duration),
  final: String(finalShare(FULL)),
  returning: share(FULL.phases.finalHoldEnd + 0.55, FULL.duration),
} as const;
type Still = keyof typeof SEQUENCE;
const STILLS = Object.keys(SEQUENCE) as Still[];
const stillPath = (still: Still): string => `docs/previews/stage-6-${still}.png`;

async function openStill(
  page: Page,
  query: string,
  frame: Frame,
  reducedMotion: 'reduce' | 'no-preference' = 'no-preference',
): Promise<void> {
  /* A new motion setting reloads an open page of the site (src/main.ts): set it on a blank one. */
  await page.goto('about:blank');
  await page.emulateMedia({ reducedMotion });
  await page.setViewportSize(frame);
  await page.goto(`/?quality=high&${query}`);
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_TIMEOUT });
  await nextFrames(page);
}

/** A camera of the scene in a 1920 × 1080 frame, to find a point of the studio on screen. */
function cameraOf(position: Point3, target: Point3, fov: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(fov, HERO_FRAME.width / HERO_FRAME.height, 0.1, 60);
  camera.position.set(position.x, position.y, position.z);
  camera.lookAt(target.x, target.y, target.z);
  camera.updateMatrixWorld();
  return camera;
}

function orbitCamera(key: OrbitKey): PerspectiveCamera {
  const az = (key.azimuth * Math.PI) / 180;
  const el = (key.elevation * Math.PI) / 180;
  const { target } = key;
  return cameraOf(
    {
      x: target.x + key.distance * Math.cos(el) * Math.cos(az),
      y: target.y + key.distance * Math.sin(el),
      z: target.z + key.distance * Math.cos(el) * Math.sin(az),
    },
    target,
    key.fov,
  );
}

/** A square of `size` px round a point of the scene on screen. */
function rectAt(camera: PerspectiveCamera, point: Point3, size: number): Rect {
  const ndc = new Vector3(point.x, point.y, point.z).project(camera);
  const x = ((ndc.x + 1) / 2) * HERO_FRAME.width;
  const y = ((1 - ndc.y) / 2) * HERO_FRAME.height;
  return [Math.round(x - size / 2), Math.round(y - size / 2), size, size];
}

/**
 * Floor in the light spot of the top light, in front of the bike's right side (the camera's
 * side in both views), clear of its shadow.
 */
const POOL: Point3 = { x: 0.3, y: 0, z: 0.95 };

test('previews: the final screen, its way in and out, the reduced variant', async ({ page }) => {
  test.setTimeout(180_000);
  for (const still of STILLS) {
    await openStill(page, `scrollAt=${SEQUENCE[still]}`, HERO_FRAME);
    await page.screenshot({ path: stillPath(still) });
  }
  await openStill(page, `scrollAt=${String(finalShare(FULL))}`, DESKTOP_FRAME);
  await page.screenshot({ path: 'docs/previews/stage-6-final-1440.png' });
  await openStill(page, `scrollAt=${String(finalShare(REDUCED))}`, HERO_FRAME, 'reduce');
  await page.screenshot({ path: 'docs/previews/stage-6-final-reduced.png' });

  await openWorkbench(
    page,
    Object.fromEntries(STILLS.map((still) => [`${still}.png`, stillPath(still)])),
  );
  await saveSheet(
    page,
    [
      { sources: ['assembled.png', 'turning.png'], frame: HERO_FRAME },
      { sources: ['final.png', 'returning.png'], frame: HERO_FRAME },
    ],
    'docs/previews/stage-6-sheet.png',
  );
});

test('the final screen: the call to action in the middle, over the bike, its links', async ({
  page,
}) => {
  for (const [name, plan, motion] of [
    ['full', FULL, 'no-preference'],
    ['reduced', REDUCED, 'reduce'],
  ] as const) {
    await openStill(page, `scrollAt=${String(finalShare(plan))}`, DESKTOP_FRAME, motion);
    await expect(html(page)).toHaveAttribute('data-phase', 'final');
    const heading = page.getByRole('heading', { name: COPY.final.title });
    await expect(heading).toBeVisible();
    await expect(finalScreen(page).getByText(AUTHOR.nickname, { exact: true })).toBeVisible();
    const upwork = finalScreen(page).getByRole('link', { name: COPY.final.upwork.label });
    await expect(upwork).toHaveAttribute('href', AUTHOR.upworkUrl);
    await expect(upwork).toHaveAttribute('target', '_blank');
    await expect(upwork).toHaveAttribute('rel', 'noopener noreferrer');

    /* Centred across the frame, in the studio above the bike. */
    const box = await finalScreen(page).boundingBox();
    const title = await heading.boundingBox();
    if (box === null || title === null) {
      throw new Error('The final screen has no box');
    }
    await note(`${name}: final block`, JSON.stringify(box));
    expect(Math.abs(title.x + title.width / 2 - DESKTOP_FRAME.width / 2)).toBeLessThanOrEqual(1);
    expect(box.y).toBeGreaterThan(DESKTOP_FRAME.height * 0.15);
    expect(box.y + box.height).toBeLessThanOrEqual(DESKTOP_FRAME.height * 0.45);

    /* The one link, the Upwork button, takes the click; nothing of the scroll scene is up. */
    await expect(finalScreen(page).getByRole('link')).toHaveCount(1);
    const linkBox = await upwork.boundingBox();
    if (linkBox === null) {
      throw new Error('The Upwork button has no box');
    }
    const hit = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('a')?.className ?? '',
      { x: linkBox.x + linkBox.width / 2, y: linkBox.y + linkBox.height / 2 },
    );
    expect(hit).toBe('final__button');
    await expect(page.getByRole('navigation', { name: COPY.parts.label })).toBeHidden();
    await expect(page.locator('.callout').filter({ visible: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: COPY.hero.title })).toBeHidden();
  }

  /* Before it and after it the final screen is hidden and out of reach. */
  for (const at of [FULL.phases.reassemblyEnd, FULL.phases.finalEnd]) {
    await openStill(page, `scrollAt=${share(at, FULL.duration)}`, DESKTOP_FRAME);
    await expect(finalScreen(page)).toBeHidden();
    expect(await finalScreen(page).evaluate((element) => (element as HTMLElement).inert)).toBe(
      true,
    );
  }
});

test('the final screen dims the light on the bike and the floor, not the studio backdrop', async ({
  page,
}) => {
  test.skip(!OBSIDIAN_STUDIO, OBSIDIAN_ONLY);
  test.setTimeout(120_000);
  await openStill(page, `scrollAt=${String(finalShare(FULL))}`, HERO_FRAME);
  await page.screenshot({ path: 'test-results/stage-6-final.png' });
  /* The same light at rest, in the profile still: the camera of ?view=profile. */
  await openStill(page, 'view=profile', HERO_FRAME);
  await page.screenshot({ path: 'test-results/stage-6-profile.png' });
  const mainTone = await tokenColour(page, '--color-obsidian');

  const profile = CAMERA_CONFIG.views.profile;
  const restRect = rectAt(cameraOf(profile.position, profile.target, CAMERA_CONFIG.fov), POOL, 24);
  const finalRect = rectAt(orbitCamera(DISASSEMBLY_CONFIG.full.final.camera.key), POOL, 24);
  await openWorkbench(page, {
    'final.png': 'test-results/stage-6-final.png',
    'profile.png': 'test-results/stage-6-profile.png',
  });
  const rest = meanColour(await pixels(page, 'profile.png', restRect));
  const dimmed = meanColour(await pixels(page, 'final.png', finalRect));
  await note(
    'floor in the light spot',
    `rest ${rgbText(rest)} at ${restRect.join(' ')}, final ${rgbText(dimmed)} at ${finalRect.join(' ')}`,
  );
  /* Dimmed by the lights' share, not out: still above the unlit studio. */
  expect(luma(dimmed)).toBeLessThan(luma(rest) * 0.8);
  expect(luma(dimmed)).toBeGreaterThan(luma(mainTone) + 5);

  /* The studio round the text keeps its tone: cold, no lighter than the token. */
  for (const rect of [
    [60, 120, 150, 150],
    [1700, 120, 150, 150],
    [1650, 520, 120, 120],
  ] as const) {
    const studio = meanColour(await pixels(page, 'final.png', rect));
    await note('studio, final', `${rect.join(' ')}: ${rgbText(studio)}`);
    expectStudio(studio, mainTone, rect.join(' '));
  }
});

test('the scroll stops on the final screen, its links take focus, then the ride-off starts', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize(DESKTOP_FRAME);
  await page.goto('/?quality=low');
  await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: READY_AFTER_INTRO });
  await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
  const started = Date.now();
  /* Fast to the exploded view; the smoothed scroll runs on a little and settles. */
  while ((await phase(page)) !== 'exploded' && Date.now() - started < 90_000) {
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(60);
  }
  let settled = -1;
  for (let y = await page.evaluate(() => window.scrollY); y !== settled;) {
    settled = y;
    await page.waitForTimeout(300);
    y = await page.evaluate(() => window.scrollY);
  }
  expect(['exploded', 'reassembly']).toContain(await phase(page));
  /* Softly through the reassembly into the hold, until the links take clicks. */
  while (
    (await finalScreen(page).evaluate((element) => (element as HTMLElement).inert)) &&
    Date.now() - started < 150_000
  ) {
    await page.mouse.wheel(0, 150);
    await page.waitForTimeout(150);
  }
  expect(await phase(page)).toBe('final');
  await expect(html(page)).toHaveAttribute('data-state', 'ready');
  await expect(page.getByRole('heading', { name: COPY.final.title })).toBeVisible();

  await page.keyboard.press('Tab');
  /* The final screen's link: the one in the page text is out of the Tab order. */
  await expect(
    finalScreen(page).getByRole('link', { name: COPY.final.upwork.label }),
  ).toBeFocused();

  /* Further down the scroll the chain of stage 5b takes over. */
  while ((await html(page).getAttribute('data-state')) !== 'outro') {
    expect(Date.now() - started).toBeLessThan(200_000);
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(60);
  }
  await expect(finalScreen(page)).toBeHidden();
});
