import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173', browserName: 'chromium', viewport: { width: 1280, height: 640 } },
  webServer: { command: 'npm run preview', port: 4173, reuseExistingServer: false, timeout: 60_000 },
});
