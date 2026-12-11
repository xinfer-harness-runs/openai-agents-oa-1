import { defineConfig } from '@playwright/test'
const port = process.env.E2E_PORT ?? '4317'
const baseURL = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90000,
  workers: 2,
  use: { baseURL, actionTimeout: 4000, viewport: { width: 1280, height: 720 } },
  webServer: {
    command: 'pnpm exec tsx src/start.ts',
    env: { PORT: port, TEST_MODE: '1', AI_MODEL: 'fake' },
    url: baseURL + '/health',
    reuseExistingServer: false,
  },
})
