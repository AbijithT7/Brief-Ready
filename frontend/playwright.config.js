import { defineConfig, devices } from '@playwright/test'

const mockURL = 'http://127.0.0.1:5185'
const apiURL = 'http://127.0.0.1:5186'
function server(port, mode) {
  return {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort --bypass-lock --mode test-${mode}`,
    url: `http://127.0.0.1:${port}`,
    env: { VITE_DATA_MODE: mode, VITE_API_BASE_URL: '/contract-test' },
  }
}

export default defineConfig({
  testDir: './tests',
  reporter: 'list',
  workers: 2,
  use: { channel: process.env.PLAYWRIGHT_CHANNEL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', testMatch: 'review.spec.js', use: { baseURL: mockURL, viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', testMatch: 'review.spec.js', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium', baseURL: mockURL } },
    { name: 'api', testMatch: 'api.spec.js', use: { baseURL: apiURL } },
  ],
  webServer: [server(5185, 'mock'), server(5186, 'api')],
})
