import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_ADMIN_EMAIL
const password = process.env.SAFE_E2E_ADMIN_PASSWORD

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

function currentTotp(secret: string, stepOffset = 0): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset))
  const digest = createHmac('sha1', base32Bytes(secret)).update(counter).digest()
  const offset = digest[digest.length - 1]! & 0x0f
  const value = (
    ((digest[offset]! & 0x7f) << 24) |
    (digest[offset + 1]! << 16) |
    (digest[offset + 2]! << 8) |
    digest[offset + 3]!
  )
  return String(value % 1_000_000).padStart(6, '0')
}

async function waitForStableTotpWindow(): Promise<void> {
  const remaining = 30_000 - (Date.now() % 30_000)
  if (remaining < 4_000) await new Promise((resolve) => setTimeout(resolve, remaining + 100))
}

test('Admin sin MFA queda limitado al enrolamiento y luego entra con permiso', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py')

  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const login = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)
  await expect(page).toHaveURL(/\/app\/configuracion$/)
  await expect(page.getByRole('heading', { name: 'Protege tu cuenta administrativa' })).toBeVisible()

  await page.goto('/app/admin/usuarios')
  await expect(page).toHaveURL(/\/app\/configuracion$/)
  await expect(page.getByRole('heading', { name: 'Protege tu cuenta administrativa' })).toBeVisible()
  const denied = await page.request.get('/api/v1/admin/me/authorization')
  expect(denied.status()).toBe(403)
  expect((await denied.json()).error.code).toBe('ADMIN_MFA_REQUIRED')

  await page.locator('#collab-mfa-current-password').fill(password!)
  const setupResponse = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/account/mfa/setup')
      && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Configurar 2FA' }).click()
  const setup = await setupResponse
  expect(setup.status()).toBe(200)
  const { secret } = await setup.json() as { secret: string; otpauth_uri: string }
  await expect(page.locator('#collab-mfa-enable-code')).toBeVisible()
  await waitForStableTotpWindow()
  await page.locator('#collab-mfa-enable-code').fill(currentTotp(secret, -1))
  const enableResponse = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/account/mfa/enable')
      && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Activar y volver a iniciar sesión' }).click()
  expect((await enableResponse).status()).toBe(204)
  await expect(page).toHaveURL(/\/login\?mfa_updated=1$/)

  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const challenge = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await challenge).status()).toBe(403)
  await expect(page.locator('#login-mfa-code')).toBeVisible()
  await waitForStableTotpWindow()
  await page.locator('#login-mfa-code').fill(currentTotp(secret))
  const verified = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await verified).status()).toBe(200)

  await page.goto('/app/admin/usuarios')
  await expect(page).toHaveURL(/\/app\/admin\/usuarios$/)
  await expect(page.getByRole('heading', { name: /usuarios/i })).toBeVisible()
  const authorization = await page.request.get('/api/v1/admin/me/authorization')
  expect(authorization.status()).toBe(200)
  expect((await authorization.json()).permissions).toContain('ADMIN_ACCESS')

  await page.goto('/app/configuracion')
  await expect(page.getByText('Protegida con una aplicación TOTP.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Desactivar 2FA' })).toHaveCount(0)
  expect(pageErrors).toEqual([])
})
