import { defineConfig, devices } from '@playwright/test'

const browserPath =
  process.env.SAFE_PLAYWRIGHT_CHROME ??
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const backendPort = process.env.SAFE_PLAYWRIGHT_API_PORT ?? '18000'
const frontendPort = process.env.SAFE_PLAYWRIGHT_FRONTEND_PORT ?? '15173'
const frontendCommand = process.env.SAFE_PLAYWRIGHT_PRODUCTION === '1' ? 'preview' : 'dev'
process.env.SAFE_API_PROXY_TARGET = `http://localhost:${backendPort}`
process.env.SAFE_FRONTEND_BASE_URL = `http://localhost:${frontendPort}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${frontendPort}`,
    launchOptions: { executablePath: browserPath },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `..\\backend\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --host localhost --port ${backendPort}`,
      cwd: '../backend',
      url: `http://localhost:${backendPort}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `npm run ${frontendCommand} -- --host localhost --port ${frontendPort} --strictPort`,
      url: `http://localhost:${frontendPort}`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
})
