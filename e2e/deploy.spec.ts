import { expect, test, type Page } from '@playwright/test';
import vercel from '../vercel.json' with { type: 'json' };
import { COPY } from '../src/data/copy.ts';
import { wheelOn } from './scroll-moves.ts';
import { DESKTOP_FRAME, READY_TIMEOUT } from './stills.ts';

/**
 * Stage 6, the deploy: the build is served with the headers of vercel.json (the preview
 * server sends the same, vite.config.ts), the page names itself with its meta tags and icons,
 * and nothing in it, from the loader through the ride-off to the drive-in after it, breaks the
 * Content-Security-Policy that keeps every request on the site's own domain (AGENTS.md rule 8).
 */

const SITE_HEADERS = vercel.headers.find((rule) => rule.source === '/(.*)')?.headers ?? [];
const html = (page: Page) => page.locator('html');

/** Collects CSP violations and console errors from before the page's first script. */
async function watch(page: Page): Promise<() => Promise<string[]>> {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  await page.addInitScript(() => {
    const violations: string[] = [];
    Object.assign(window, { cspViolations: violations });
    document.addEventListener('securitypolicyviolation', (event) => {
      violations.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  return async () => [
    ...errors,
    ...(await page.evaluate(() =>
      'cspViolations' in window && Array.isArray(window.cspViolations)
        ? window.cspViolations.map(String)
        : ['the CSP watch did not start'],
    )),
  ];
}

test('the build is served with the site headers, its meta tags and icon', async ({
  page,
  request,
}) => {
  const response = await page.goto('/?view=threeQuarter');
  const headers = response?.headers() ?? {};
  for (const { key, value } of SITE_HEADERS) {
    expect(headers[key.toLowerCase()], key).toBe(value);
  }
  expect(headers['content-security-policy']).toContain("default-src 'self'");
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-frame-options']).toBe('DENY');

  await expect(page).toHaveTitle(COPY.pageTitle);
  const content = (selector: string) => page.locator(selector).getAttribute('content');
  expect(await content('meta[name="description"]')).toBeTruthy();
  expect(await content('meta[property="og:title"]')).toBe(COPY.siteTitle);
  expect(await content('meta[name="theme-color"]')).toBe('#050505');

  const icon = await page.locator('link[rel="icon"]').getAttribute('href');
  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  for (const [path, type] of [
    [icon ?? '', 'image/svg+xml'],
    [touchIcon ?? '', 'image/png'],
    ['/og-image.jpg', 'image/jpeg'],
  ] as const) {
    const file = await request.get(path);
    expect(file.status(), path).toBe(200);
    expect(file.headers()['content-type'], path).toContain(type);
  }
  /* The social image: 1200 × 630, the size link previews expect; the iOS icon: 180 × 180. */
  const sizeOf = (path: string): Promise<number[]> =>
    page.evaluate(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    }, path);
  expect(await sizeOf('/og-image.jpg')).toEqual([1200, 630]);
  expect(await sizeOf(touchIcon ?? '')).toEqual([180, 180]);
});

/*
 * On high (ambient occlusion, depth of field) and on low, and the whole chain: the loader,
 * the drive-in, the scroll scene to the end, the ride-off and the drive-in that follows it,
 * until the page is ready again.
 */
for (const tier of ['high', 'low'] as const) {
  test(`nothing breaks the Content-Security-Policy from the loader to the drive-in again, ${tier}`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const problems = await watch(page);
    await page.setViewportSize(DESKTOP_FRAME);
    await page.goto(`/?quality=${tier}`);
    await expect(html(page)).toHaveAttribute('data-state', 'ready', {
      timeout: READY_TIMEOUT + 13_000,
    });
    await page.mouse.move(DESKTOP_FRAME.width / 2, DESKTOP_FRAME.height / 2);
    const started = Date.now();
    while ((await html(page).getAttribute('data-state')) !== 'outro') {
      expect(Date.now() - started).toBeLessThan(150_000);
      await wheelOn(page, 1200);
    }
    await expect(html(page)).toHaveAttribute('data-state', 'intro', { timeout: 30_000 });
    await expect(html(page)).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
    await expect(html(page)).toHaveAttribute('data-quality', tier);
    expect(await problems()).toEqual([]);
  });
}
