import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

const defaultChrome: Record<string, string> = {
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  linux: '/usr/bin/google-chrome',
}
const browserEngine = process.env.SAFE_PLAYWRIGHT_BROWSER ?? 'chromium'
if (!['chromium', 'firefox', 'webkit'].includes(browserEngine)) {
  throw new Error(`Unsupported SAFE_PLAYWRIGHT_BROWSER: ${browserEngine}`)
}
// PROD-14 / CI-3: sin Chrome del sistema (contenedores Linux), se usa el Chromium
// de Playwright (`npx playwright install chromium`). `SAFE_PLAYWRIGHT_BROWSER`
// permite ejecutar la misma suite también en Firefox y WebKit.
const systemChrome = browserEngine === 'chromium' ? defaultChrome[process.platform] : undefined
const browserPath = browserEngine === 'chromium'
  ? process.env.SAFE_PLAYWRIGHT_CHROME
    ?? (systemChrome && existsSync(systemChrome) ? systemChrome : undefined)
  : undefined
const browserDevice = browserEngine === 'firefox'
  ? devices['Desktop Firefox']
  : browserEngine === 'webkit'
    ? devices['Desktop Safari']
    : devices['Desktop Chrome']
const backendPython = process.env.SAFE_E2E_PYTHON ?? (process.platform === 'win32'
  ? '..\\backend\\.venv\\Scripts\\python.exe'
  : '../backend/.venv/bin/python')
const backendPythonCommand = `"${backendPython}"`
const backendPort = process.env.SAFE_PLAYWRIGHT_API_PORT ?? '18000'
const frontendPort = process.env.SAFE_PLAYWRIGHT_FRONTEND_PORT ?? '15173'
const productionPreview = process.env.SAFE_PLAYWRIGHT_PRODUCTION === '1'
const externalServers = process.env.SAFE_PLAYWRIGHT_EXTERNAL_SERVERS === '1'
process.env.SAFE_API_PROXY_TARGET = `http://localhost:${backendPort}`
process.env.SAFE_PREVIEW_HOST = 'localhost'
process.env.SAFE_PREVIEW_PORT = frontendPort
process.env.SAFE_FRONTEND_BASE_URL = `http://localhost:${frontendPort}`

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    ...browserDevice,
    baseURL: `http://localhost:${frontendPort}`,
    launchOptions: {
      executablePath: browserPath,
      // La suite no depende de internet: cualquier host salvo localhost falla al
      // instante (fuentes, fotos de relleno, mapas), así un tercero lento no puede
      // colgar `load`/`reload` ni volver intermitente un test (PROD-17).
      args: browserEngine === 'chromium'
        ? ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost']
        : [],
    },
    trace: 'retain-on-failure',
  },
  webServer: externalServers ? [] : [
    {
      command: `${backendPythonCommand} -m uvicorn app.main:app --host localhost --port ${backendPort}`,
      cwd: '../backend',
      url: `http://localhost:${backendPort}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: productionPreview
        ? 'npm run preview:ci'
        : `npm run dev -- --host localhost --port ${frontendPort} --strictPort`,
      url: `http://localhost:${frontendPort}`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
})
