import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://127.0.0.1:4201' },
  webServer: { command: 'npm run preview', url: 'http://127.0.0.1:4201', reuseExistingServer: false },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { viewport: { width: 375, height: 740 } } },
  ],
})
