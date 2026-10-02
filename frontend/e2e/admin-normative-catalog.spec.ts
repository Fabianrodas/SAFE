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

test('Admin ve el catálogo normativo persistido después de navegar y refrescar', async ({ page }) => {
  test.skip(!email || !password || !secret, 'run backend/tests/e2e/run_collaborator_browser.py')
  test.setTimeout(90_000)

  const pageErrors: string[] = []
  const catalogResponses: number[] = []
  let failFirstCatalogLoad = true
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (url.pathname === '/api/v1/admin/normative-catalog' && response.request().method() === 'GET') {
      catalogResponses.push(response.status())
    }
  })
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.route('**/api/v1/admin/normative-catalog', async (route) => {
    if (failFirstCatalogLoad && route.request().method() === 'GET') {
      failFirstCatalogLoad = false
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'TEMPORARY_UNAVAILABLE', message: 'Catálogo temporalmente no disponible.' },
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

  const firstCatalog = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/normative-catalog')
      && response.request().method() === 'GET',
  )
  await page.goto('/app/admin/parametros')
  const firstResponse = await firstCatalog
  expect(firstResponse.status()).toBe(503)
  await expect(page.getByRole('alert')).toContainText('Catálogo temporalmente no disponible.')
  const retryCatalog = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/normative-catalog')
      && response.request().method() === 'GET',
  )
  await page.getByRole('button', { name: 'Reintentar' }).click()
  const retryResponse = await retryCatalog
  expect(retryResponse.status()).toBe(200)
  type NormativeCatalog = {
    obligations: Array<{ id: string; nombre: string }>
    norms: unknown[]
    rules: unknown[]
    parameters: unknown[]
  }
  const persistedCatalog = await retryResponse.json() as NormativeCatalog
  expect(persistedCatalog.obligations.length).toBeGreaterThan(0)
  await expect(page.getByRole('heading', { name: 'Parámetros normativos' })).toBeVisible()
  await expect(
    page.getByRole('row').filter({ hasText: persistedCatalog.obligations[0]!.nombre }),
  ).toHaveCount(1)

  const refreshedCatalog = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/normative-catalog')
      && response.request().method() === 'GET',
  )
  await page.reload()
  expect((await refreshedCatalog).status()).toBe(200)
  await expect(page.getByRole('row').filter({ hasText: persistedCatalog.obligations[0]!.nombre })).toHaveCount(1)
  expect(catalogResponses).toEqual([503, 200, 200])
  expect(pageErrors).toEqual([])
})
