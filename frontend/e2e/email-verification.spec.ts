import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '@playwright/test'

const backendDirectory = path.resolve('..', 'backend')
const sinkDirectory = path.join(backendDirectory, '.email-sink')
const cleanupScript = path.join(backendDirectory, 'scripts', 'cleanup_email_e2e.py')
const python = path.join(backendDirectory, '.venv', 'Scripts', 'python.exe')

test('registro y verificación por correo resisten reload y replay', async ({ page }) => {
  const email = `qa-${randomUUID()}@example.org`
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  const verificationRequests: string[] = []
  const errorResponses: { url: string; status: number }[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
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

  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/signup')
    await expect(page.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible()
    await expect(page.getByText(/versiones 1\.0/i)).toBeVisible()
    await page.getByLabel('Nombres').fill('QA SAFE')
    await page.getByLabel('Apellidos').fill('Verificación')
    await page.getByLabel('Correo electrónico').fill(email)
    await page.locator('#signup-password').fill('CorrectHorseBattery123!')
    await page.getByRole('checkbox').click()
    await page.getByRole('button', { name: 'Crear cuenta' }).click()
    await expect(page.getByRole('status')).toContainText(email)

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
    await expect(page.getByRole('alert')).toContainText('ya se usó o venció')
    expect(verificationRequests).toHaveLength(2)

    await page.goto('/login')
    await page.getByLabel('Correo electrónico').fill(email)
    await page.locator('#login-password').fill('IncorrectPassword123!')
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page.getByRole('alert')).toContainText('Correo o contraseña incorrectos')
    await expect(page).toHaveURL(/\/login$/)

    await page.locator('#login-password').fill('CorrectHorseBattery123!')
    await page.getByRole('checkbox').click()
    await page.getByRole('button', { name: 'Ingresar' }).click()
    await expect(page).toHaveURL(/\/app\/dashboard$/)
    await expect(page.getByRole('heading', { name: 'Hola, QA' })).toBeVisible()
    await page.reload()
    await expect(page).toHaveURL(/\/app\/dashboard$/)
    await expect(page.getByRole('heading', { name: 'Hola, QA' })).toBeVisible()

    const localStorageAuth = await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.toLowerCase().includes('auth') || key.toLowerCase().includes('token')),
    )
    expect(localStorageAuth).toEqual([])

    await page.getByRole('button', { name: /Menú de cuenta de QA SAFE Verificación/ }).click()
    await page.getByText('Cerrar sesión', { exact: true }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.goto('/app/dashboard')
    await expect(page).toHaveURL(/\/login$/)
    expect(pageErrors).toEqual([])
    expect(errorResponses).toContainEqual(expect.objectContaining({ status: 400 }))
    expect(errorResponses.some(({ url, status }) => url.includes('/auth/me') && status === 401)).toBe(true)
    expect(errorResponses.some(({ url, status }) => url.includes('/auth/login') && status === 401)).toBe(true)
    expect(
      consoleErrors.every((message) =>
        message.includes('400 (Bad Request)') || message.includes('401 (Unauthorized)'),
      ),
    ).toBe(true)
  } finally {
    execFileSync(python, [cleanupScript, email], { cwd: backendDirectory })
  }
})
