import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_DASHBOARD_ADMIN_EMAIL
const password = process.env.SAFE_E2E_DASHBOARD_ADMIN_PASSWORD
const secret = process.env.SAFE_E2E_DASHBOARD_ADMIN_TOTP_SECRET

function base32Bytes(value: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0
  let accumulator = 0
  const bytes: number[] = []
  for (const character of value.replace(/=+$/g, '').toUpperCase()) {
    const digit = alphabet.indexOf(character)
    if (digit < 0) throw new Error('Clave MFA Base32 no válida.')
    accumulator = (accumulator << 5) | digit
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((accumulator >> bits) & 0xff)
      accumulator &= (1 << bits) - 1
    }
  }
  return Buffer.from(bytes)
}

function currentTotp(value: string, step: number): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', base32Bytes(value)).update(counter).digest()
  const offset = digest[digest.length - 1]! & 0x0f
  const code = ((digest[offset]! & 0x7f) << 24)
    | (digest[offset + 1]! << 16)
    | (digest[offset + 2]! << 8)
    | digest[offset + 3]!
  return String(code % 1_000_000).padStart(6, '0')
}

async function nextTotpStep(previousStep: number): Promise<number> {
  const stepNow = () => Math.floor(Date.now() / 30_000)
  while (stepNow() <= previousStep) await new Promise((resolve) => setTimeout(resolve, 100))
  return stepNow()
}

test('Admin dashboard loads real aggregate metrics and recovers from a temporary error', async ({ page }) => {
  test.skip(!email || !password || !secret, 'run backend/tests/e2e/run_collaborator_browser.py')
  test.setTimeout(60_000)

  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const statuses: number[] = []
  // Se activa justo antes de navegar: tras el login la app ya pide métricas y
  // consumiría el fallo simulado antes de que el test lo espere.
  let failFirstRead = false
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === '/api/v1/admin/dashboard-metrics') {
      statuses.push(response.status())
    }
  })
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/v1/admin/dashboard-metrics', async (route) => {
    if (failFirstRead && route.request().method() === 'GET') {
      failFirstRead = false
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Métricas temporalmente no disponibles.' } }),
      })
      return
    }
    await route.continue()
  })

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const challenge = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await challenge).status()).toBe(403)
  await expect(page.locator('#login-mfa-code')).toBeVisible()
  const loginStep = await nextTotpStep(Math.floor(Date.now() / 30_000))
  await page.locator('#login-mfa-code').fill(currentTotp(secret!, loginStep))
  const login = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  // El login redirige al dashboard, que ya lee métricas: esperar esa lectura
  // antes de activar el fallo simulado para el siguiente acceso.
  const postLoginMetrics = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/dashboard-metrics'),
  )
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)
  await postLoginMetrics

  statuses.length = 0
  failFirstRead = true
  const initialMetrics = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/dashboard-metrics'),
  )
  await page.goto('/app/dashboard')
  expect((await initialMetrics).status()).toBe(503)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('No se pudieron cargar las métricas')

  const retriedMetrics = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/dashboard-metrics'),
  )
  await page.getByRole('button', { name: 'Reintentar' }).click()
  const response = await retriedMetrics
  expect(response.status()).toBe(200)
  const payload = await response.json() as {
    totals: Record<string, number>
    monthly: Array<{ month: string; registrations: number; subscriptions: number }>
  }
  const cards = page.locator('.admin-kpi-grid')
  await expect(cards).toContainText(String(payload.totals.active_users))
  await expect(cards).toContainText(String(payload.totals.registered_companies))
  await expect(cards).toContainText(String(payload.totals.active_subscriptions))
  await expect(cards).toContainText(String(payload.totals.validated_professionals))
  // El gráfico de crecimiento recorta los meses vacíos del inicio; sus lecturas resumen el último mes.
  await expect(page.getByRole('heading', { name: 'Crecimiento de la plataforma' })).toBeVisible()
  const lecturas = page.getByRole('region', { name: 'Qué dice el periodo' })
  await expect(lecturas).toContainText('Cuentas nuevas este mes')
  await expect(lecturas).toContainText(String(payload.monthly[payload.monthly.length - 1].registrations))
  expect(payload.monthly).toHaveLength(12)

  const refreshedMetrics = page.waitForResponse(
    (item) => item.url().endsWith('/api/v1/admin/dashboard-metrics'),
  )
  await page.reload()
  expect((await refreshedMetrics).status()).toBe(200)
  expect(statuses).toEqual([503, 200, 200])
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
