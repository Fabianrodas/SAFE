import { createHmac } from 'node:crypto'
import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_APPLICATION_ADMIN_EMAIL
const password = process.env.SAFE_E2E_APPLICATION_ADMIN_PASSWORD
const secret = process.env.SAFE_E2E_APPLICATION_ADMIN_TOTP_SECRET
const applicantEmail = process.env.SAFE_E2E_APPLICATION_EMAIL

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

async function waitForNextTotpStep(previousStep: number): Promise<number> {
  const stepNow = () => Math.floor(Date.now() / 30_000)
  while (stepNow() <= previousStep) await new Promise((resolve) => setTimeout(resolve, 100))
  return stepNow()
}

test('Admin revisa adjuntos privados, registra evidencia y aprueba con auditoría y activación', async ({ page }) => {
  test.skip(!email || !password || !secret || !applicantEmail, 'run backend/tests/e2e/run_collaborator_browser.py')
  test.setTimeout(90_000)

  const pageErrors: string[] = []
  const apiResponses: Array<{ path: string; status: number }> = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname
    if (path.startsWith('/api/v1/admin/applications')) apiResponses.push({ path, status: response.status() })
  })
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  const challenge = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await challenge).status()).toBe(403)
  const loginStep = await waitForNextTotpStep(Math.floor(Date.now() / 30_000))
  const currentLoginStep = Math.floor(Date.now() / 30_000)
  await page.locator('#login-mfa-code').fill(currentTotp(secret!, loginStep - currentLoginStep))
  const verified = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await verified).status()).toBe(200)
  await expect(page).toHaveURL(/\/app\//)
  await expect(page.locator('main h1, main h2').first()).toBeVisible()

  await page.goto('/app/admin/usuarios?tab=applications')
  await expect(page.getByRole('heading', { name: 'Solicitudes profesionales' })).toBeVisible()
  await page.getByLabel('Buscar postulaciones').fill(applicantEmail!)
  const applicantRow = page.getByRole('row').filter({ hasText: applicantEmail! })
  // This list is loaded over the API and can render after the default 5-second
  // assertion window on a cold production preview.
  await expect(applicantRow).toHaveCount(1, { timeout: 15_000 })
  await applicantRow.getByRole('button', { name: 'Revisar' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ada E2E Review' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText(/revisión humana/i)).toBeVisible()

  const cvDownload = page.waitForEvent('download')
  await dialog.getByRole('link', { name: /Descargar hoja de vida/ }).click()
  expect((await cvDownload).suggestedFilename()).toBe('cv-e2e.pdf')
  const credentialDownload = page.waitForEvent('download')
  await dialog.getByRole('link', { name: /Descargar credencial/ }).click()
  expect((await credentialDownload).suggestedFilename()).toBe('credencial-e2e.pdf')

  const reviewStep = await waitForNextTotpStep(loginStep)
  const currentStep = Math.floor(Date.now() / 30_000)
  await dialog.getByLabel('Evidencia de revisión manual para aprobar').fill(
    'Fixture sintético E2E; consulta pública de prueba confirmada.',
  )
  await dialog.getByLabel('Código de autenticación MFA').fill(currentTotp(secret!, reviewStep - currentStep))
  const stepUp = page.waitForResponse((response) => response.url().endsWith('/api/v1/admin/step-up'))
  const approval = page.waitForResponse((response) => response.url().endsWith('/review') && response.request().method() === 'POST')
  await dialog.getByRole('button', { name: 'Aprobar profesional' }).click()
  expect((await stepUp).status()).toBe(200)
  const approvalResponse = await approval
  expect(approvalResponse.status()).toBe(200)
  const responseBody = await approvalResponse.json() as Record<string, unknown>
  expect(responseBody).not.toHaveProperty('token')
  await expect(page.getByRole('status').filter({
    hasText: 'Aprobación registrada. El enlace quedó en el buzón local de este equipo; no se envió correo externo.',
  }))
    .toBeVisible()

  await page.reload()
  await page.getByLabel('Buscar postulaciones').fill(applicantEmail!)
  const approvedRow = page.getByRole('row').filter({ hasText: applicantEmail! })
  await expect(approvedRow).toContainText('Aprobada', { timeout: 15_000 })
  await approvedRow.getByRole('button', { name: 'Revisar' }).click()
  await expect(page.getByRole('dialog', { name: 'Ada E2E Review' })).toContainText(
    'Fixture sintético E2E; consulta pública de prueba confirmada.',
  )
  await expect(page.getByRole('button', { name: 'Aprobar profesional' })).toHaveCount(0)
  expect(apiResponses.length).toBeGreaterThanOrEqual(5)
  expect(apiResponses.every((response) => response.status === 200)).toBe(true)
  expect(pageErrors).toEqual([])
})
