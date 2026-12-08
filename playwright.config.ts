import { defineConfig, devices } from '@playwright/test';

const CHROMIUM = {
  ...devices['Desktop Chrome'],
  viewport: { width: 1440, height: 900 },
  launchOptions: {
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  },
};

/*
 * Two sets run on their own, outside `npm run test:e2e`, which names the three desktop
 * projects. perf (`npm run perf`): the frame-rate probe, a measurement with nothing to check
 * but that frames come. previews (`npm run previews`): before | after sheets of past stages,
 * drawn from images kept in docs/previews; they check no code.
 */
const PERF = /perf\.spec\.ts$/;
const ARCHIVE_SHEETS = /(stage-3g|stage-3g-shape|stage-5-tube)\.spec\.ts$/;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop-chromium', testIgnore: [PERF, ARCHIVE_SHEETS], use: CHROMIUM },
    /* Firefox and WebKit (Safari's engine) run the smoke test only: no pixel checks. */
    {
      name: 'desktop-firefox',
      testMatch: /smoke\.spec\.ts$/,
      use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'desktop-webkit',
      testMatch: /smoke\.spec\.ts$/,
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'perf', testMatch: PERF, use: CHROMIUM },
    { name: 'previews', testMatch: ARCHIVE_SHEETS, use: CHROMIUM },
  ],
  /* Always a fresh build: a preview server left running would serve an old one. */
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
