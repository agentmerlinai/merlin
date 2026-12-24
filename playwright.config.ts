import { defineConfig, devices } from '@playwright/test';

/* One project per viewport. The screenshot name embeds the project name, so the
   widths never share a baseline. The 320 project runs the full route matrix and
   the spec skips routes without a fixed panel: the short fold is only a new
   geometry on panels, and the runtime law already covers every route at 320. */
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  phone: { width: 375, height: 812 },
  small: { width: 320, height: 568 },
} as const;

export default defineConfig({
  testDir: 'tests/visual',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  /* A baseline is a committed image, not a host-specific file: the default
     `-darwin` suffix would fork the set per OS, so the path is flat. */
  snapshotPathTemplate: '{testDir}/snapshots/{arg}{ext}',
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      maxDiffPixels: 50,
      threshold: 0.2,
      stylePath: 'tests/visual/steady.css',
    },
  },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  webServer: {
    /* A screenshot is evidence only when it comes from the current tree. The
       command rebuilds first and the server refuses a stale artifact; reusing
       an unknown server would let a month-old build set the baseline. */
    command: 'npm run preview:fresh',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
  },
  projects: [
    ...Object.entries(VIEWPORTS).map(([name, viewport]) => ({
      name,
      testMatch: /site\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport },
    })),
    /* The 1024 rung is the frame's stack seam; three page-wide stills are
       enough to witness it without a fifth copy of every route baseline. */
    {
      name: 'laptop',
      testMatch: /layout\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1024, height: 900 } },
    },
    /* One surface crop at DPR 2: the page set cannot see a 1px border or a
       3px icon offset, and those are the chip's whole contract. Diagrams use
       the same rung for the same reason: a tile edge is 1 drawing unit. */
    {
      name: 'surface',
      /* Anchored: `pack-diagram` owns its own project and base names. */
      testMatch: /(^|[\\/])(surface|diagram)\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], viewport: VIEWPORTS.desktop, deviceScaleFactor: 2 },
    },
    /* The narrow reading is a different drawing, not a scaled one, so it needs
       its own still at the phone rung. The match is exact: `pack-diagram` owns
       its own project and base names. */
    {
      name: 'surface-phone',
      testMatch: /(^|[\\/])diagram\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
    },
    /* One diagram under every pack, with and without hue. A pack is applied at
       runtime, so the route baselines never render a non-default pack. */
    {
      name: 'pack-diagram',
      testMatch: /pack-diagram\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: VIEWPORTS.desktop },
    },
    /* Component crops are small locator stills at DPR 2: they catch a glyph
       size or line-alignment drift without re-reviewing a whole page. */
    {
      name: 'component-desktop',
      testMatch: /components\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], viewport: VIEWPORTS.desktop, deviceScaleFactor: 2 },
    },
    {
      name: 'component-phone',
      testMatch: /components\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], viewport: VIEWPORTS.phone, deviceScaleFactor: 2 },
    },
  ],
});
