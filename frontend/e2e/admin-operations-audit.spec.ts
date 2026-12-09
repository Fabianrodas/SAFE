import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_OPERATIONS_ADMIN_EMAIL
const password = process.env.SAFE_E2E_OPERATIONS_ADMIN_PASSWORD
const secret = process.env.SAFE_E2E_OPERATIONS_ADMIN_TOTP_SECRET
const incidentId = process.env.SAFE_E2E_OPERATIONS_INCIDENT_ID
const incidentCode = process.env.SAFE_E2E_OPERATIONS_INCIDENT_CODE
const alertIp = process.env.SAFE_E2E_OPERATIONS_ALERT_IP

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

test('Admin operational audit resolves an incident and displays derived security alerts', async ({ page }) => {
  test.skip(
    !email || !password || !secret || !incidentId || !incidentCode || !alertIp,
    'run backend/tests/e2e/run_collaborator_browser.py',
  )
  test.setTimeout(120_000)

  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const pendingConsoleDetails: Promise<void>[] = []
  const operationStatuses: number[] = []
  const alertStatuses: number[] = []
  const resolveStatuses: number[] = []
  let failOperationsReadsUntilRetry = true
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', async (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      const pending = Promise.all(message.args().map(async (argument) => {
        try {
          return await argument.evaluate((value: unknown) => {
            if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ''}`
            if (typeof value === 'string') return value
            if (typeof value === 'object' && value !== null && 'message' in value) {
              const error = value as { name?: string; message?: string; stack?: string }
              return `${error.name ?? 'Error'}: ${error.message ?? ''}\n${error.stack ?? ''}`
            }
            return ''
          })
        } catch {
          return ''
        }
      })).then((details) => {
        consoleErrors.push([message.text(), ...details.filter(Boolean)].join('\n'))
      })
      pendingConsoleDetails.push(pending)
    }
  })
  page.on('response', (response) => {
    const pathname = new URL(response.url()).pathname
    if (pathname === '/api/v1/admin/operations-audit') operationStatuses.push(response.status())
    if (pathname === '/api/v1/admin/security-alerts') alertStatuses.push(response.status())
    if (pathname.endsWith('/resolve')) resolveStatuses.push(response.status())
  })
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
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
  await expect(page).toHaveURL(/\/app\//)
  await expect(page.locator('main h1, main h2').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Algo salió mal' })).toHaveCount(0)

  // El inicio de Administración puede abrir esta vista al completar el ingreso. Instala el
  // fallo temporal justo antes de cargarla para que el E2E siempre pruebe su recuperación.
  await page.route('**/api/v1/admin/operations-audit*', async (route) => {
    if (failOperationsReadsUntilRetry && route.request().method() === 'GET') {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Historial temporalmente no disponible.' } }),
      })
      return
    }
    await route.continue()
  })

  operationStatuses.length = 0
  const initialOperations = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/admin/operations-audit'
      && response.request().method() === 'GET'
      && response.status() === 503,
  )
  await page.goto('/app/admin/incidencias-auditoria')
  expect((await initialOperations).status()).toBe(503)
  await expect(page.getByRole('heading', { name: 'Incidencias y auditoría' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Historial temporalmente no disponible.')
  await page.waitForLoadState('networkidle')
  expect(operationStatuses.some((status) => status === 503)).toBe(true)
  failOperationsReadsUntilRetry = false
  const retriedOperations = page.waitForResponse(
    (response) => response.url().includes('/api/v1/admin/operations-audit')
      && response.request().method() === 'GET',
  )
  await page.getByRole('button', { name: 'Reintentar' }).click()
  expect((await retriedOperations).status()).toBe(200)
  const incidentRow = page.getByRole('row').filter({ hasText: incidentCode! })
  await expect(incidentRow).toHaveCount(1)
  await incidentRow.getByRole('button', { name: `Ver incidencia ${incidentCode}` }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByRole('heading', { name: incidentCode! })).toBeVisible()
  await expect(drawer.getByRole('heading', { name: incidentCode! })).toBeFocused()
  const mutationStep = await nextTotpStep(loginStep)
  await drawer.getByLabel('Código de autenticación').fill(currentTotp(secret!, mutationStep))
  const resolution = page.waitForResponse(
    (response) => response.url().endsWith(`/api/v1/admin/operations-audit/incidents/${incidentId}/resolve`),
  )
  const refreshedOperations = page.waitForResponse(
    (response) => response.url().includes('/api/v1/admin/operations-audit')
      && response.request().method() === 'GET',
  )
  await drawer.getByRole('button', { name: 'Marcar como resuelta' }).click()
  expect((await resolution).status()).toBe(200)
  expect((await refreshedOperations).status()).toBe(200)
  await expect(page.getByRole('row').filter({ hasText: incidentCode! })).toContainText(/resuelta/i)

  await page.goto(`/app/admin/incidencias-auditoria?incidencia=${encodeURIComponent(incidentCode!)}`)
  const linkedDrawer = page.getByRole('dialog', { name: incidentCode! })
  await expect(linkedDrawer).toBeVisible()
  await linkedDrawer.getByRole('button', { name: 'Cerrar panel' }).click()
  await expect(linkedDrawer).toHaveCount(0)
  await expect(page).toHaveURL(/\/incidencias-auditoria$/)

  const securityPage = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/security-alerts')
      && response.request().method() === 'GET',
  )
  await page.goto('/app/admin/alertas-seguridad')
  expect((await securityPage).status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Alertas de seguridad' })).toBeVisible()
  const alertRow = page.getByRole('row').filter({ hasText: alertIp! })
  await expect(alertRow).toContainText('3 intentos')
  await alertRow.getByRole('button', { name: 'Ver alerta Intentos de acceso consecutivos' }).click()
  const alertDrawer = page.getByRole('dialog')
  await expect(alertDrawer).toContainText('No identificada')
  await expect(alertDrawer).toContainText('No disponible')

  const reloadedAlerts = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/admin/security-alerts')
      && response.request().method() === 'GET',
  )
  await page.reload()
  expect((await reloadedAlerts).status()).toBe(200)
  const reloadedAlertRow = page.getByRole('row').filter({ hasText: alertIp! })
  await expect(reloadedAlertRow).toContainText('3 intentos')
  await Promise.all(pendingConsoleDetails)
  const lastFailedOperationsRead = operationStatuses.lastIndexOf(503)
  expect(lastFailedOperationsRead).toBeGreaterThanOrEqual(0)
  expect(operationStatuses.slice(lastFailedOperationsRead + 1).every((status) => status === 200)).toBe(true)
  expect(alertStatuses.every((status) => status === 200)).toBe(true)
  expect(resolveStatuses).toEqual([200])
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
