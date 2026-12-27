import { defineConfig, devices } from '@playwright/test';

/* One project per hero viewport. The screenshot name embeds the project name,
   so the widths never share a baseline. Site specs are the home and batch
   hero shots only. */
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 375, height: 812 },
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
    /* Verify and CI build dist first. Standalone runs fail on a stale/missing
       artifact; reuseExistingServer can reuse an already-running preview. */
    command: 'npm run preview',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
  },
  projects: [
    ...Object.entries(VIEWPORTS).map(([name, viewport]) => ({
      name,
      testMatch: /site\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport },
    })),
  ],
});
