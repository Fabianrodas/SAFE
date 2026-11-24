import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_MANAGEMENT_ADMIN_EMAIL
const password = process.env.SAFE_E2E_MANAGEMENT_ADMIN_PASSWORD
const secret = process.env.SAFE_E2E_MANAGEMENT_ADMIN_TOTP_SECRET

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

test('Admin carga el catálogo financiero persistido, recupera errores y conserva datos tras refresh', async ({ page }) => {
  test.skip(!email || !password || !secret, 'run backend/tests/e2e/run_collaborator_browser.py')
  test.setTimeout(90_000)

  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const catalogResponses: number[] = []
  let failFirstLoad = true
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === '/api/v1/admin/financial-catalog'
      && response.request().method() === 'GET') catalogResponses.push(response.status())
  })
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/v1/admin/financial-catalog', async (route) => {
    if (failFirstLoad && route.request().method() === 'GET') {
      failFirstLoad = false
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'TEMPORARY_UNAVAILABLE', message: 'Catálogo financiero temporalmente no disponible.' },
        }),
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
  const verified = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await verified).status()).toBe(200)

  const failedLoad = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/financial-catalog')
      && response.request().method() === 'GET',
  )
  await page.goto('/app/admin/parametros')
  expect((await failedLoad).status()).toBe(503)
  await page.getByRole('tab', { name: 'Indicadores' }).click()
  await expect(page.getByRole('alert')).toContainText('Catálogo financiero temporalmente no disponible.')
  await page.getByRole('combobox', { name: 'Categoría' }).selectOption({ label: 'Conceptos financieros' })
  await expect(page.getByText('No hay datos financieros disponibles.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nuevo' })).toBeDisabled()
  await expect(page.getByRole('table').first()).not.toContainText('ACTIVO_CORRIENTE')

  const retriedLoad = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/financial-catalog')
      && response.request().method() === 'GET',
  )
  await page.getByRole('button', { name: 'Reintentar catálogo financiero' }).click()
  const retryResponse = await retriedLoad
  expect(retryResponse.status()).toBe(200)
  type FinancialCatalog = {
    indicators: Array<{ id: string; nombre: string }>
    concepts: Array<{ codigo: string; nombre: string }>
  }
  const catalog = await retryResponse.json() as FinancialCatalog
  expect(catalog.indicators.length).toBeGreaterThan(0)
  await page.getByRole('combobox', { name: 'Categoría' }).selectOption({ label: 'Indicadores' })
  const indicatorName = catalog.indicators[0]!.nombre
  const indicatorsTable = page.getByRole('table', { name: 'Indicadores: parámetros administrados' })
  await expect(indicatorsTable.getByRole('row').filter({ hasText: indicatorName })).toHaveCount(1)

  const refreshedLoad = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/financial-catalog')
      && response.request().method() === 'GET',
  )
  await page.reload()
  expect((await refreshedLoad).status()).toBe(200)
  await page.getByRole('tab', { name: 'Indicadores' }).click()
  await expect(indicatorsTable.getByRole('row').filter({ hasText: indicatorName })).toHaveCount(1)
  expect(catalogResponses).toEqual([503, 200, 200])
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
