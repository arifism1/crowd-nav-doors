import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5201', browserName: 'chromium', viewport: { width: 1280, height: 720 } },
  webServer: { command: 'npm run preview', port: 5201, reuseExistingServer: false, timeout: 60_000 },
});
