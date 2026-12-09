import { createHmac } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

const email = process.env.SAFE_E2E_MANAGEMENT_ADMIN_EMAIL
const password = process.env.SAFE_E2E_MANAGEMENT_ADMIN_PASSWORD
const secret = process.env.SAFE_E2E_MANAGEMENT_ADMIN_TOTP_SECRET
const companyRuc = process.env.SAFE_E2E_COMPANY_RUC
const tourEmail = process.env.SAFE_E2E_TOUR_USER_EMAIL
const collaboratorEmail = process.env.SAFE_E2E_COLLABORATOR_EMAIL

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

function currentTotp(value: string, stepOffset = 0): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset))
  const digest = createHmac('sha1', base32Bytes(value)).update(counter).digest()
  const offset = digest[digest.length - 1]! & 0x0f
  const code = ((digest[offset]! & 0x7f) << 24)
    | (digest[offset + 1]! << 16)
    | (digest[offset + 2]! << 8)
    | digest[offset + 3]!
  return String(code % 1_000_000).padStart(6, '0')
}

async function waitForStepAfter(previousStep: number): Promise<number> {
  const stepNow = () => Math.floor(Date.now() / 30_000)
  while (stepNow() <= previousStep) await new Promise((resolve) => setTimeout(resolve, 100))
  return stepNow()
}

// El colaborador suspendido es compartido por los demás specs: si este falla a mitad,
// se reactiva por API para no dejar a la suite sin poder iniciar sesión.
async function restoreCollaborator(page: Page, userId: string, previousStep: number): Promise<void> {
  const csrf = async () => ((await (await page.request.get('/api/v1/security/csrf-token')).json()) as { csrf_token: string }).csrf_token
  const step = await waitForStepAfter(previousStep)
  await page.request.post('/api/v1/admin/step-up', {
    headers: { 'X-CSRF-Token': await csrf() },
    data: { code: currentTotp(secret!, step - Math.floor(Date.now() / 30_000)) },
  })
  const restored = await page.request.patch(`/api/v1/admin/management/users/${userId}/state`, {
    headers: { 'X-CSRF-Token': await csrf() },
    data: { estado: 'ACTIVO' },
  })
  if (!restored.ok()) console.error(`No se pudo reactivar al colaborador compartido (${restored.status()}).`)
}

test('Admin gestiona cuentas respaldadas por API, con TOTP, recarga y errores recuperables', async ({ page }) => {
  test.skip(!email || !password || !secret || !companyRuc || !tourEmail || !collaboratorEmail, 'run backend/tests/e2e/run_collaborator_browser.py')
  // Tres pasos TOTP distintos (login, suspender, reactivar) y la restauración pueden sumar ~120 s de espera.
  test.setTimeout(190_000)

  const pageErrors: string[] = []
  const managementResponses: Array<{ path: string; status: number }> = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname
    if (path.startsWith('/api/v1/admin/management/')) {
      managementResponses.push({ path, status: response.status() })
    }
  })

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const challenge = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await challenge).status()).toBe(403)
  await expect(page.locator('#login-mfa-code')).toBeVisible()
  const loginStep = await waitForStepAfter(Math.floor(Date.now() / 30_000))
  await page.locator('#login-mfa-code').fill(
    currentTotp(secret!, loginStep - Math.floor(Date.now() / 30_000)),
  )
  const verified = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await verified).status()).toBe(200)

  await page.goto('/app/admin/usuarios?tab=companies')
  await expect(page).toHaveURL(/\/app\/admin\/usuarios\?tab=companies$/)
  await expect(page.getByRole('heading', { name: 'Empresas', level: 2 })).toBeVisible()
  await page.getByLabel('Buscar Empresas').fill(companyRuc!)
  const companyRow = page.getByRole('row').filter({ hasText: companyRuc! })
  await expect(companyRow).toHaveCount(1)
  await expect(companyRow.getByText('Acme', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Suspender empresa' })).toHaveCount(0)
  await companyRow.getByRole('button', { name: 'Ver empresa Acme' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByText(/meta financiera/i)).toHaveCount(0)
  await page.getByRole('button', { name: 'Cerrar diálogo' }).click()

  await page.getByRole('tab', { name: 'Colaboradores' }).click()
  await page.getByLabel('Buscar Colaboradores').fill(collaboratorEmail!)
  await expect(page.getByText('Browser Ada')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Suspender cuenta' })).toBeVisible()

  let lastTotpStep = loginStep
  const suspendButton = page.getByRole('button', { name: 'Suspender cuenta' })
  await suspendButton.click()
  await expect(page.getByRole('note')).toContainText(/El colaborador tiene \d+ citas? vigentes?\./)
  await expect(page.getByRole('note')).toContainText(/no cancelará las citas existentes/)
  await expect(page.getByRole('dialog', { name: 'Confirmar suspensión' })).toBeVisible()
  const suspendStep = await waitForStepAfter(lastTotpStep)
  await page.getByLabel('Código de autenticación').fill(currentTotp(secret!, suspendStep - Math.floor(Date.now() / 30_000)))
  const stepUpResponse = page.waitForResponse((response) => response.url().endsWith('/api/v1/admin/step-up'))
  const suspendResponse = page.waitForResponse((response) => response.url().includes('/management/users/') && response.request().method() === 'PATCH')
  await page.getByRole('button', { name: 'Confirmar cambio' }).click()
  expect((await stepUpResponse).status()).toBe(200)
  const suspended = await suspendResponse
  expect(suspended.status()).toBe(200)
  const suspendedUserId = new URL(suspended.url()).pathname.split('/').at(-2)!
  lastTotpStep = suspendStep
  let reactivated = false
  try {
    await expect(page.getByRole('button', { name: 'Reactivar cuenta' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('tab', { name: 'Colaboradores' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('button', { name: 'Reactivar cuenta' })).toBeVisible()

    await page.getByRole('button', { name: 'Reactivar cuenta' }).click()
    await expect(page.getByRole('dialog', { name: 'Confirmar reactivación' })).toBeVisible()
    const reactivateStep = await waitForStepAfter(lastTotpStep)
    lastTotpStep = reactivateStep
    await page.getByLabel('Código de autenticación').fill(currentTotp(secret!, reactivateStep - Math.floor(Date.now() / 30_000)))
    const reactivationResponse = page.waitForResponse((response) => response.url().includes('/management/users/') && response.request().method() === 'PATCH')
    await page.getByRole('button', { name: 'Confirmar cambio' }).click()
    expect((await reactivationResponse).status()).toBe(200)
    reactivated = true
  } finally {
    if (!reactivated) await restoreCollaborator(page, suspendedUserId, lastTotpStep)
  }

  let failUsersOnce = true
  await page.route('**/api/v1/admin/management/users**', async (route) => {
    if (failUsersOnce) {
      failUsersOnce = false
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Servicio de prueba temporalmente no disponible.' } }),
      })
      return
    }
    await route.continue()
  })
  await page.getByRole('tab', { name: 'Usuarios sin empresa' }).click()
  await expect(page.getByRole('alert')).toContainText('Servicio de prueba temporalmente no disponible.')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByText('Browser Tour')).toBeVisible()
  await page.getByLabel('Buscar Usuarios sin empresa').fill(tourEmail!)
  const tourRow = page.getByRole('row').filter({ hasText: tourEmail! })
  await expect(tourRow).toHaveCount(1)
  await expect(tourRow.getByText('Browser Tour')).toBeVisible()

  await page.goto('/app/admin/usuarios?tab=collaborators')
  await expect(page.getByRole('tab', { name: 'Colaboradores' })).toHaveAttribute('aria-selected', 'true')
  await page.getByLabel('Buscar Colaboradores').fill(collaboratorEmail!)
  const finalCollaboratorRow = page.getByRole('row').filter({ hasText: collaboratorEmail! })
  await expect(finalCollaboratorRow).toHaveCount(1)
  await expect(finalCollaboratorRow.getByText('Browser Ada')).toBeVisible()
  expect(managementResponses.some((response) => response.path.endsWith('/companies') && response.status === 200)).toBe(true)
  expect(managementResponses.some((response) => response.path.endsWith('/collaborators') && response.status === 200)).toBe(true)
  expect(managementResponses.some((response) => response.path.endsWith('/users') && response.status === 200)).toBe(true)
  expect(pageErrors).toEqual([])
})
