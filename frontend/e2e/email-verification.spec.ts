import { execFileSync } from 'node:child_process'
import { createHmac, randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '@playwright/test'

const backendDirectory = path.resolve('..', 'backend')
const sinkDirectory = process.env.SAFE_EMAIL_SINK_DIR ?? path.join(backendDirectory, '.email-sink')
const cleanupScript = path.join(backendDirectory, 'scripts', 'cleanup_email_e2e.py')
// El venv usa `Scripts/python.exe` en Windows y `bin/python` en macOS/Linux.
const python = process.env.SAFE_E2E_PYTHON ?? (process.platform === 'win32'
  ? path.join(backendDirectory, '.venv', 'Scripts', 'python.exe')
  : path.join(backendDirectory, '.venv', 'bin', 'python'))

function totp(secret: string, timestamp = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const character of secret) bits += alphabet.indexOf(character).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g)?.map((byte) => Number.parseInt(byte, 2)) ?? [])
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(Math.floor(timestamp / 30_000)))
  const digest = createHmac('sha1', key).update(message).digest()
  const offset = digest[digest.length - 1]! & 0x0f
  const value = digest.readUInt32BE(offset) & 0x7fffffff
  return String(value % 1_000_000).padStart(6, '0')
}

function generateCompanyRuc(): string {
  const serial = Number.parseInt(randomUUID().replaceAll('-', '').slice(0, 6), 16) % 1_000_000
  const prefix = `179${serial.toString().padStart(6, '0')}`
  const weights = [4, 3, 2, 7, 6, 5, 4, 3, 2]
  const remainder = [...prefix].reduce((sum, digit, index) => sum + Number(digit) * weights[index]!, 0) % 11
  const rawCheckDigit = 11 - remainder
  const checkDigit = rawCheckDigit === 11 ? 0 : rawCheckDigit === 10 ? 1 : rawCheckDigit
  return `${prefix}${checkDigit}001`
}

test('registro y verificaciÃ³n por correo resisten reload y replay', async ({ page }) => {
  test.setTimeout(180_000)
  const email = `qa-${randomUUID()}@example.org`
  const registrationRuc = process.env.SAFE_E2E_REGISTRATION_RUC ?? generateCompanyRuc()
  const consoleErrors: string[] = []
  const pendingConsoleDetails: Promise<void>[] = []
  const pageErrors: string[] = []
  const verificationRequests: string[] = []
  const errorResponses: { url: string; status: number }[] = []
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const url = page.url()
    const pending = Promise.all(message.args().map(async (argument) => {
      try {
        return await argument.evaluate((value: unknown) => {
          if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ''}`
          if (typeof value === 'string') return value
          if (typeof value === 'object' && value !== null && 'message' in value) {
            const error = value as { name?: string; message?: string }
            return `${error.name ?? 'Error'}: ${error.message ?? ''}`
          }
          return ''
        })
      } catch {
        return ''
      }
    })).then((details) => {
      const detail = details.filter(Boolean).join('\n')
      const resourceUrl = message.location().url
      consoleErrors.push(`${url} ${resourceUrl} ${message.text()}${detail ? `\n${detail}` : ''}`)
    })
    pendingConsoleDetails.push(pending)
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/auth/verify-email')) verificationRequests.push(request.url())
  })
  page.on('response', (response) => {
    if (response.status() >= 400) {
      errorResponses.push({ url: response.url(), status: response.status() })
    }
  })
  await page.addInitScript(() => {
    const key = '__safeQaConsoleErrors'
    let errors: string[] = []
    try {
      const stored = sessionStorage.getItem(key)
      if (stored) errors = JSON.parse(stored) as string[]
    } catch { /* about:blank may have an opaque origin */ }
    const target = window as typeof window & { __safeQaConsoleErrors?: string[] }
    target.__safeQaConsoleErrors = errors
    const originalError = console.error
    console.error = (...args: Parameters<typeof console.error>) => {
      const format = (value: unknown) => {
        if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ''}`
        if (typeof value === 'object' && value !== null && 'message' in value) {
          const error = value as { name?: string; message?: unknown; stack?: unknown }
          return `${error.name ?? 'Error'}: ${String(error.message ?? '')}\n${String(error.stack ?? '')}`
        }
        return typeof value === 'string' ? value : String(value)
      }
      target.__safeQaConsoleErrors?.push(args.map(format).join(' '))
      try {
        sessionStorage.setItem(key, JSON.stringify(target.__safeQaConsoleErrors))
      } catch { /* diagnostics must not interfere with the application */ }
      originalError(...args)
    }
  })
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body: '' }),
  )
  await page.route('https://images.unsplash.com/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1" />',
  }))

  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/signup?plan=CRECIMIENTO')
    await expect(page.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible()
    await expect(page.locator('#signup-acepto')).toBeEnabled()
    await page.locator('#signup-nombres').fill('QA SAFE')
    await page.locator('#signup-apellidos').fill('VerificaciÃ³n')
    await page.locator('#signup-email').fill(email)
    await page.locator('#signup-password').fill('CorrectHorseBattery123!')
    await page.getByRole('checkbox').click()
    await page.getByRole('button', { name: 'Crear cuenta' }).click()
    await expect(page.getByRole('status')).toContainText(email)

    let resetUrl: string | undefined
    await expect
      .poll(async () => {
        const filenames = await readdir(sinkDirectory).catch(() => [])
        for (const filename of filenames) {
          const message = JSON.parse(
            await readFile(path.join(sinkDirectory, filename), 'utf-8'),
          ) as { to: string; verification_url: string }
          if (message.to === email) return message.verification_url
        }
        return undefined
      })
      .toBeTruthy()
    const messages = await Promise.all(
      (await readdir(sinkDirectory)).map(async (filename) =>
        JSON.parse(await readFile(path.join(sinkDirectory, filename), 'utf-8')) as {
          to: string
          verification_url: string
        },
      ),
    )
    const verificationUrl = messages.find((message) => message.to === email)?.verification_url
    expect(verificationUrl).toBeDefined()

    await page.goto(verificationUrl!)
    await expect(page.getByRole('status')).toContainText('Correo verificado')
    await page.reload()
    await expect(page.getByRole('status')).toContainText('Correo verificado')
    expect(verificationRequests).toHaveLength(1)

    await page.goto(verificationUrl!)
    await expect(page.getByRole('alert')).toContainText(/ya se us/)
    expect(verificationRequests).toHaveLength(2)

    await page.goto('/login')
    await page.locator('#login-email').fill(email)
    await page.locator('#login-password').fill('IncorrectPassword123!')
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page.getByRole('alert')).toContainText(/Correo o contrase/)
    await expect(page).toHaveURL(/\/login$/)

    await page.evaluate(() => localStorage.setItem('safe.portal.tema', 'oscuro'))
    await page.locator('#login-password').fill('CorrectHorseBattery123!')
    await page.getByRole('checkbox').click()
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page).toHaveURL(/\/app\/dashboard(?:\?.*)?$/)
    await expect(page.getByRole('heading', { name: 'Hola, QA' })).toBeVisible()
    await expect(page.locator('#portal-shell')).not.toHaveClass(/\bdark\b/)

    const walkthroughTitles = [
      'Tu resumen financiero',
      'La información de tu empresa',
      'Estados financieros',
      'Indicadores financieros',
      'Obligaciones y fechas',
      'Prueba escenarios',
      'Encuentra profesionales',
    ]
    const walkthrough = page.getByRole('dialog')
    for (const [index, title] of walkthroughTitles.entries()) {
      await expect(walkthrough.getByRole('heading', { name: title })).toBeVisible()
      if (index < walkthroughTitles.length - 1) {
        await walkthrough.getByRole('button', { name: 'Siguiente' }).click()
      }
    }
    await walkthrough.getByRole('button', { name: 'Elegir un plan' }).click()
    await expect(page).toHaveURL(/\/app\/onboarding\/plan$/)
    await expect(page.getByRole('heading', { name: 'Escoge el plan ideal para tu empresa' })).toBeVisible()
    await expect(page.getByRole('button', { name: /Plan Crecimiento/i })).toHaveAttribute('aria-pressed', 'true')

    // El recorrido se puede repetir desde el menú móvil y abandonar sin repetir la compra.
    await page.goto('/app/dashboard?tour=1&walkthrough=1&step=0')
    await expect(page.getByRole('button', { name: 'Salir del modo Tour' })).toBeVisible()
    await page.getByRole('button', { name: 'Salir del modo Tour' }).click()
    await expect(page).toHaveURL(/\/app\/onboarding\/plan$/)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Abrir menú' }).click()
    await page.getByRole('link', { name: 'Modo Tour' }).click()
    await expect(page).toHaveURL(/\/app\/dashboard\?tour=1&walkthrough=1&step=0$/)
    await expect(page.getByRole('button', { name: 'Salir del modo Tour' })).toBeVisible()
    await page.getByRole('button', { name: 'Salir del modo Tour' }).click()
    await expect(page).toHaveURL(/\/app\/onboarding\/plan$/)

    await page.reload()
    await expect(page.getByRole('heading', { name: 'Escoge el plan ideal para tu empresa' })).toBeVisible()

    const localStorageAuth = await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.toLowerCase().includes('auth') || key.toLowerCase().includes('token')),
    )
    expect(localStorageAuth).toEqual([])

    await page.getByRole('button', { name: /cuenta de/i }).click()
    await page.getByText(/Cerrar sesi/, { exact: true }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.goto('/app/dashboard')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.locator('#login-email')).toBeVisible()

    await page.goto('/recuperar')
    await page.locator('#recovery-email').fill(email)
    await page.getByRole('button', { name: /Enviar enlace/ }).click()
    await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible()
    await expect
      .poll(async () => {
        const filenames = await readdir(sinkDirectory).catch(() => [])
        for (const filename of filenames) {
          const message = JSON.parse(await readFile(path.join(sinkDirectory, filename), 'utf-8')) as {
            to: string
            password_reset_url?: string
          }
          if (message.to === email && message.password_reset_url) {
            resetUrl = message.password_reset_url
            return resetUrl
          }
        }
        return undefined
      })
      .toBeTruthy()
    expect(resetUrl).toBeDefined()
    await page.goto(resetUrl!)
    await page.locator('#reset-password').fill('AnotherSecurePassword456!')
    await page.locator('#reset-confirmation').fill('AnotherSecurePassword456!')
    await page.locator('form button[type="submit"]').click()
    await expect(page.getByRole('status')).toContainText('Ya puedes iniciar sesi')

    await page.goto('/login')
    await page.locator('#login-email').fill(email)
    await page.locator('#login-password').fill('AnotherSecurePassword456!')
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page).toHaveURL(/\/app\/onboarding\/plan$/)
    await expect(page.getByRole('heading', { name: 'Escoge el plan ideal para tu empresa' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Algo salió mal' })).toHaveCount(0)

    // La preferencia de Modo guiado sigue disponible durante la exploración y no se queda activada.
    await page.goto('/app/configuracion?tour=1&browse=1')
    await expect(page.getByText('Modo Tour · Referencial')).toBeVisible()
    await page.waitForLoadState('networkidle')
    const guidedMode = page.getByRole('switch', { name: 'Modo guiado' })
    await expect(guidedMode).toBeVisible()
    const preferencePatches: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('/api/v1/account/preferences') && request.method() === 'PATCH') {
        preferencePatches.push(request.url())
      }
    })
    const guidedModeInitiallyEnabled = (await guidedMode.getAttribute('aria-checked')) === 'true'
    await guidedMode.click()
    await expect(guidedMode).toHaveAttribute('aria-checked', String(!guidedModeInitiallyEnabled))
    await guidedMode.click()
    await expect(guidedMode).toHaveAttribute('aria-checked', String(guidedModeInitiallyEnabled))
    expect(preferencePatches).toEqual([])

    await page.goto('/app/onboarding/plan')
    await page.getByRole('button', { name: /Plan Esencial/i }).click()
    await page.getByRole('button', { name: 'Continuar con Esencial' }).click()
    const checkout = page.getByRole('dialog', { name: 'Confirmar plan Esencial' })
    await expect(checkout.getByRole('heading', { name: 'Confirmar plan Esencial' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(checkout).toHaveCount(0)
    await page.getByRole('button', { name: 'Continuar con Esencial' }).click()
    await page.getByRole('button', { name: 'Simular compra' }).click()
    await expect(page).toHaveURL(/\/app\/empresa\/registrar$/)
    await expect(page.getByRole('heading', { name: 'Registrar empresa' })).toBeVisible()
    await page.reload()
    await expect(page).toHaveURL(/\/app\/empresa\/registrar$/)
    await page.goto('/planes')
    await page.getByRole('button', { name: 'Continuar registro' }).first().click()
    await expect(page).toHaveURL(/\/app\/empresa\/registrar$/)

    await page.getByRole('button', { name: /cuenta de/i }).click()
    await page.getByText(/Cerrar sesi/, { exact: true }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.goto('/app/empresa/registrar')
    await expect(page).toHaveURL(/\/login$/)
    await page.locator('#login-email').fill(email)
    await page.locator('#login-password').fill('AnotherSecurePassword456!')
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page).toHaveURL(/\/app\/empresa\/registrar$/)
    await expect(page.getByRole('heading', { name: 'Registrar empresa' })).toBeVisible()
    await page.goto('/app/onboarding/plan')
    await expect(page).toHaveURL(/\/app\/empresa\/registrar$/)

    const catalogRequests: string[] = []
    const rucValidationRequests: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/catalogs/company-onboarding')) catalogRequests.push(request.url())
      if (request.url().includes('/company-onboarding/validate-ruc')) rucValidationRequests.push(request.url())
    })
    await page.goto('/app/empresa/registrar')
    await expect(page.getByRole('heading', { name: 'Registrar empresa' })).toBeVisible()
    await expect(page.getByText('Cargando catálogos de empresa…')).toHaveCount(0)
    await expect(page.locator('#reg-tipo-contribuyente')).toBeVisible()
    await page.locator('#reg-tipo-contribuyente').click()
    await page.getByRole('option').nth(1).click()
    await page.locator('#reg-estructura').click()
    await page.getByRole('option').first().click()
    await page.locator('#reg-razon-social').fill('QA Compania')
    await page.locator('#reg-nombre-comercial').fill('QA Comercial')
    await page.locator('#reg-ruc').fill(registrationRuc)
    await page.locator('#reg-fecha-constitucion').fill('2016-03-14')
    await page.locator('#reg-num-empleados').fill('4')
    await expect.poll(async () => page.evaluate(() =>
      Object.keys(sessionStorage).filter((key) => key.startsWith('safe.portal.empresa-registro-borrador.v1:')),
    )).toHaveLength(1)
    const savedDraft = await page.evaluate((ruc) => {
      const key = Object.keys(sessionStorage).find((item) => item.startsWith('safe.portal.empresa-registro-borrador.v1:'))
      const value = key ? sessionStorage.getItem(key) : null
      return { value, containsRuc: value?.includes(ruc) ?? false }
    }, registrationRuc)
    expect(savedDraft.value).toBeTruthy()
    expect(savedDraft.containsRuc).toBe(false)
    await page.reload()
    await expect(page.getByText(/Recuperamos tu avance para esta cuenta/)).toBeVisible()
    await expect(page.locator('#reg-razon-social')).toHaveValue('QA Compania')
    await expect(page.locator('#reg-nombre-comercial')).toHaveValue('QA Comercial')
    await expect(page.locator('#reg-ruc')).toHaveValue('')
    await expect(page.locator('#reg-num-empleados')).toHaveValue('4')

    await page.locator('#reg-ruc').fill(`${registrationRuc.slice(0, 10)}002`)
    await page.getByRole('button', { name: 'Siguiente' }).click()
    await expect(page.getByRole('alert')).toContainText('terminar en 001')
    await expect(page.getByRole('heading', { name: 'Datos generales' })).toBeVisible()
    await page.locator('#reg-ruc').fill(registrationRuc)
    await page.getByRole('button', { name: 'Siguiente' }).click()
    await expect(page.getByRole('heading', { name: 'Datos fiscales' })).toBeVisible()
    await page.locator('#reg-regimen').click()
    await page.getByRole('option').first().click()
    await page.locator('#reg-actividad').click()
    await page.getByRole('option').first().click()
    await page.getByRole('button', { name: 'Siguiente' }).click()
    await expect(page.getByRole('heading', { name: /Contacto y representante/ })).toBeVisible()
    await page.locator('#reg-correo').fill('contacto@qa.example')
    await page.locator('#reg-telefono').fill('+593 2 555 0101')
    await page.locator('#reg-rep-nombre').fill('Ada Lovelace')
    await page.locator('#reg-rep-cedula').fill('1710034065')
    await page.locator('#reg-provincia').click()
    await page.getByRole('option').first().click()
    await page.locator('#reg-ciudad').fill('Quito')
    await page.locator('#reg-direccion').fill('Av. SAFE 123')
    await page.getByRole('button', { name: 'Siguiente' }).click()
    await expect(page.getByRole('heading', { name: /Revisi/ })).toBeVisible()
    await expect(page.getByText('Ada Lovelace')).toBeVisible()
    const registrationResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith('/api/v1/companies') && response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Registrar empresa' }).click()
    const registrationResponse = await registrationResponsePromise
    expect(registrationResponse.status()).toBe(201)
    const registeredCompany = await registrationResponse.json() as { id: string; representante: { cedula?: string } }
    expect(registeredCompany.id).toBeTruthy()
    expect(registeredCompany.representante.cedula).toBeUndefined()
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) =>
      key.startsWith('safe.portal.empresa-registro-borrador.v1:'),
    ))).toEqual([])
    await expect(page).toHaveURL(/\/app\/dashboard$/)
    await expect(page.getByRole('heading', { name: 'Hola, QA' })).toBeVisible()
    await expect(page.getByText(/Este es el estado financiero y tributario de QA Comercial hoy\./)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Algo salió mal' })).toHaveCount(0)
    await page.reload()
    await expect(page).toHaveURL(/\/app\/dashboard$/)
    await expect(page.getByRole('heading', { name: 'Hola, QA' })).toBeVisible()
    await expect(page.getByText(/Este es el estado financiero y tributario de QA Comercial hoy\./)).toBeVisible()
    await page.goto('/app/empresa')
    await expect(page.getByRole('heading', { name: 'QA Comercial' })).toBeVisible()
    expect(catalogRequests.length).toBeGreaterThan(0)
    expect(rucValidationRequests.length).toBe(2)
    await page.goto('/planes')
    await page.getByRole('button', { name: 'Ver mi plan' }).first().click()
    await expect(page).toHaveURL(/\/app\/plan$/)

    await page.goto('/app/configuracion')
    await expect(page.getByRole('heading', { name: /Configuraci/ })).toBeVisible()
    await expect(page.getByText('Sin suscripción activa')).toBeVisible()
    const emailNotifications = page.getByRole('switch', { name: 'Notificaciones por correo' })
    await expect(emailNotifications).toBeVisible()
    const preferenceSave = page.waitForResponse((response) =>
      response.url().endsWith('/api/v1/account/preferences') && response.request().method() === 'PATCH',
    )
    await emailNotifications.click()
    expect((await preferenceSave).status()).toBe(200)
    await expect(emailNotifications).not.toBeChecked()
    const preferenceLoad = page.waitForResponse((response) =>
      response.url().endsWith('/api/v1/account/preferences') && response.request().method() === 'GET',
    )
    await page.reload()
    expect((await preferenceLoad).status()).toBe(200)
    await expect(page.getByRole('switch', { name: 'Notificaciones por correo' })).not.toBeChecked()

    const exportResponsePromise = page.waitForResponse((response) =>
      response.url().includes('/exports/diagnostic') && response.request().method() === 'GET',
    )
    const exportDownloadPromise = page.waitForEvent('download')
    await page.getByRole('radio', { name: 'Diagnóstico' }).click()
    await page.getByRole('button', { name: 'Descargar', exact: true }).click()
    const [exportResponse, exportDownload] = await Promise.all([
      exportResponsePromise,
      exportDownloadPromise,
    ])
    expect(exportResponse.status()).toBe(200)
    expect(exportDownload.suggestedFilename()).toMatch(/^safe-diagnostic-\d{4}-\d{2}-\d{2}\.json$/)
    const exportedDiagnostic = JSON.parse(await readFile(await exportDownload.path(), 'utf-8')) as {
      kind: string
      data: { status: string; score: string | null }
    }
    expect(exportedDiagnostic.kind).toBe('diagnostic')
    expect(exportedDiagnostic.data.status).toBe('NO_FINANCIAL_DATA')
    expect(exportedDiagnostic.data.score).toBeNull()

    const currentPassword = page.locator('#mfa-current-password')
    await currentPassword.fill('AnotherSecurePassword456!')
    expect(await currentPassword.evaluate((element) => (element as HTMLInputElement).value.length)).toBeGreaterThan(0)
    const setupMfaButton = page.getByRole('button', { name: 'Configurar 2FA' })
    await expect(setupMfaButton).toBeEnabled()
    await setupMfaButton.click()
    const secret = (await page.locator('code').innerText()).replaceAll(' ', '')
    const enrollmentStep = Math.floor(Date.now() / 30_000)
    await page.locator('#mfa-enable-code').fill(totp(secret))
    await page.getByRole('button', { name: /Activar y volver/ }).click()
    await expect(page).toHaveURL(/\/login\?mfa_updated=1$/)
    await page.locator('#login-email').fill(email)
    await page.locator('#login-password').fill('AnotherSecurePassword456!')
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page.locator('#login-mfa-code')).toBeVisible()
    await page.waitForTimeout(Math.max(50, (enrollmentStep + 1) * 30_000 - Date.now() + 150))
    await page.locator('#login-mfa-code').fill(totp(secret))
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page).toHaveURL(/\/app\/dashboard$/)
    await expect(page.getByRole('heading', { name: 'Hola, QA' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Algo salió mal' })).toHaveCount(0)

    await Promise.all(pendingConsoleDetails)
    const inPageErrors = await page.evaluate(() =>
      JSON.parse(sessionStorage.getItem('__safeQaConsoleErrors') ?? '[]') as string[],
    )
    consoleErrors.push(...inPageErrors.map((message) => `${page.url()} ${message}`))
    expect(pageErrors).toEqual([])
    expect(errorResponses).toContainEqual(expect.objectContaining({ status: 400 }))
    expect(errorResponses.some(({ url, status }) => url.includes('/auth/me') && status === 401)).toBe(true)
    expect(errorResponses.some(({ url, status }) => url.includes('/auth/login') && status === 401)).toBe(true)
    expect(errorResponses.some(({ url, status }) => url.endsWith('/api/v1/me/subscription') && status === 404)).toBe(true)
    expect(
      consoleErrors.every((message) =>
        message.includes('400 (Bad Request)') ||
        message.includes('401 (Unauthorized)') ||
        message.includes('403 (Forbidden)') ||
        (message.includes('404 (Not Found)') && message.includes('/api/v1/me/subscription')),
      ),
    ).toBe(true, consoleErrors.join('\n'))
  } finally {
    execFileSync(python, [cleanupScript, email], { cwd: backendDirectory })
  }
})
