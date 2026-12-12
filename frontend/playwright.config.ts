import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 45000,
  expect: { timeout: 5000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 30000,
  },
  projects: [
    {
      name: 'mobile-chromium',
      testIgnore: /.*permission\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        permissions: ['camera'],
        launchOptions: {
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            '--disable-background-timer-throttling',
          ],
        },
      },
    },
    {
      name: 'mobile-permission',
      testMatch: /.*permission\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        permissions: [],
        launchOptions: {
          args: [
            '--use-fake-device-for-media-stream',
            '--disable-background-timer-throttling',
          ],
        },
      },
    },
  ],
})
