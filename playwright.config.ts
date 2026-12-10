import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5201',
    browserName: 'chromium',
    viewport: { width: 1280, height: 720 },
    // Use the real GPU (ANGLE/Metal on macOS) instead of the software rasterizer, so frame rates mean something.
    launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: 'npm run preview', port: 5201, reuseExistingServer: false, timeout: 60_000 },
});
