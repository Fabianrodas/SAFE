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

test('Admin settings persists personal changes and recovers from API errors', async ({ page }) => {
  test.skip(!email || !password || !secret, 'run backend/tests/e2e/run_collaborator_browser.py')
  test.setTimeout(90_000)

  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const expectedNetworkErrorPaths = new Set([
    '/api/v1/auth/me',
    '/api/v1/auth/login',
    '/api/v1/account/preferences',
    '/api/v1/account/password/change',
    '/api/v1/auth/logout',
  ])
  const statuses: Record<string, number[]> = {
    login: [], account: [], preferences: [], password: [], me: [], logout: [],
  }
  const preferenceReads: number[] = []
  const preferencePatches: number[] = []
  let failFirstPreferencePatch = true
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const sourceUrl = message.location().url
    let sourcePath = ''
    try {
      sourcePath = new URL(sourceUrl).pathname
    } catch {
      // Keep errors without a parseable source; they may be application errors.
    }
    // Chromium reports expected HTTP failures in the console; Firefox may omit them.
    // Their status is asserted from responses below, so only other console errors remain.
    if (expectedNetworkErrorPaths.has(sourcePath)) return
    consoleErrors.push(message.text())
  })
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname
    if (path === '/api/v1/auth/login') statuses.login!.push(response.status())
    if (path === '/api/v1/account') statuses.account!.push(response.status())
    if (path === '/api/v1/auth/me') statuses.me!.push(response.status())
    if (path === '/api/v1/auth/logout') statuses.logout!.push(response.status())
    if (path === '/api/v1/account/preferences') {
      statuses.preferences!.push(response.status())
      if (response.request().method() === 'GET') preferenceReads.push(response.status())
      if (response.request().method() === 'PATCH') preferencePatches.push(response.status())
    }
    if (path === '/api/v1/account/password/change') statuses.password!.push(response.status())
  })
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  )
  await page.route('**/api/v1/account/preferences', async (route) => {
    if (failFirstPreferencePatch && route.request().method() === 'PATCH') {
      failFirstPreferencePatch = false
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Preferencias temporalmente no disponibles.' } }),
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
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await login).status()).toBe(200)
  await expect(page.locator('main h1, main h2').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Algo salió mal' })).toHaveCount(0)

  const initialPreferences = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/account/preferences') && response.request().method() === 'GET',
  )
  await page.goto('/app/configuracion', { waitUntil: 'domcontentloaded' })
  expect((await initialPreferences).status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Configuración', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'MFA es obligatorio para administradores' })).toBeVisible()
  await expect(page.getByText('Protegida con una aplicación TOTP.')).toBeVisible()
  await expect(page.getByText(email!)).toBeVisible()

  const globalCard = page.getByRole('heading', { name: 'Configuración global' })
    .locator('xpath=ancestor::*[contains(@class,"admin-card")][1]')
  await expect(globalCard).toContainText('no disponibles para consulta o edición')
  await expect(globalCard.getByRole('switch')).toHaveCount(0)
  await expect(globalCard.getByRole('button')).toHaveCount(0)
  await expect(globalCard.getByRole('link')).toHaveCount(0)

  const preference = page.getByRole('switch', { name: 'Notificaciones internas' })
  const original = await preference.getAttribute('aria-checked')
  expect(['true', 'false']).toContain(original)
  const changed = original === 'true' ? 'false' : 'true'
  const failedPatch = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/account/preferences') && response.request().method() === 'PATCH',
  )
  await preference.click()
  expect((await failedPatch).status()).toBe(503)
  await expect(page.getByRole('alert')).toContainText('Preferencias temporalmente no disponibles.')
  await expect(preference).toHaveAttribute('aria-checked', original!)

  const retriedPatch = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/account/preferences') && response.request().method() === 'PATCH',
  )
  await page.getByRole('button', { name: 'Reintentar' }).click()
  expect((await retriedPatch).status()).toBe(200)
  await expect(preference).toHaveAttribute('aria-checked', changed)
  await expect(page.getByRole('status')).toContainText('Preferencia guardada.')

  const reloadPreferences = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/account/preferences') && response.request().method() === 'GET',
  )
  await page.reload()
  expect((await reloadPreferences).status()).toBe(200)
  await expect(preference).toHaveAttribute('aria-checked', changed)

  await page.getByLabel('Contraseña actual', { exact: true }).fill('Wrong-Password-639!')
  await page.getByLabel('Contraseña nueva', { exact: true }).fill('Another-Password-639!')
  await page.getByLabel('Confirma contraseña nueva').fill('Another-Password-639!')
  const wrongPassword = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/account/password/change'),
  )
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  expect((await wrongPassword).status()).toBe(401)
  await expect(page.getByRole('alert')).toContainText('La contrasena actual no es correcta.')
  await expect(page.getByRole('heading', { name: 'Configuración', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Editar cuenta' })).toBeEnabled()

  await page.getByRole('button', { name: 'Editar cuenta' }).click()
  await expect(page).toHaveURL(/\/app\/configuracion\/cuenta$/)
  await expect(page.getByRole('heading', { name: 'Mi cuenta' })).toBeVisible()
  const originalName = await page.getByLabel('Nombres', { exact: true }).inputValue()
  const changedName = `${originalName} QA`
  await page.getByLabel('Nombres', { exact: true }).fill(changedName)
  const settingsPreferencesAfterEdit = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/account/preferences') && response.request().method() === 'GET',
  )
  const accountPatch = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/account') && response.request().method() === 'PATCH',
  )
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  expect((await accountPatch).status()).toBe(200)
  expect((await settingsPreferencesAfterEdit).status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Configuración', exact: true })).toBeVisible()
  await expect(page.getByText(changedName, { exact: true })).toBeVisible()

  const accountReload = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/auth/me') && response.request().method() === 'GET',
  )
  const accountPreferencesReload = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/account/preferences') && response.request().method() === 'GET',
  )
  await page.reload()
  expect((await accountReload).status()).toBe(200)
  expect((await accountPreferencesReload).status()).toBe(200)
  await expect(page.getByText(changedName, { exact: true })).toBeVisible()
  await expect(page.getByText(email!)).toBeVisible()

  await page.getByLabel('Contraseña actual', { exact: true }).fill(password!)
  await page.getByLabel('Contraseña nueva', { exact: true }).fill('Replacement-Password-639!')
  await page.getByLabel('Confirma contraseña nueva').fill('Replacement-Password-639!')
  const changedPassword = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/account/password/change'),
  )
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click()
  expect((await changedPassword).status()).toBe(204)
  await expect(page).toHaveURL(/\/login\?password_changed=1$/)
  await expect(page.getByRole('heading', { name: 'Bienvenido de vuelta' })).toBeVisible()
  await page.goto('/app/configuracion', { waitUntil: 'domcontentloaded' })
  await expect(page).toHaveURL(/\/login$/)

  expect(statuses.login).toEqual([403, 200])
  expect(statuses.account).toContain(200)
  expect(statuses.me).toContain(200)
  expect(statuses.me!.every((status) => status === 200 || status === 401)).toBe(true)
  expect(statuses.logout).toEqual([401])
  expect(preferencePatches).toEqual([503, 200])
  expect(preferenceReads.length).toBeGreaterThanOrEqual(4)
  expect(preferenceReads.every((status) => status === 200)).toBe(true)
  expect(statuses.password).toEqual([401, 204])
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
  console.log(`Admin settings API statuses: ${JSON.stringify(statuses)}`)
})
