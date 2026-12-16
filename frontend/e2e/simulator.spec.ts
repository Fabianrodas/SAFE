import { expect, test } from '@playwright/test'

// D65: el simulador ejecuta en el servidor con los escenarios iniciales y guarda
// el historial; la empresa sembrada por el runner tiene plan con SIMULADOR.
const email = process.env.SAFE_E2E_COMPANY_EMAIL
const password = process.env.SAFE_E2E_COMPANY_PASSWORD

test('la empresa ejecuta una simulación real, la ve en el historial y abre su detalle', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py')
  test.setTimeout(90_000)
  const pageErrors: string[] = []
  const serverErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 500) serverErrors.push(`${response.status()} ${response.url()}`)
  })

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL(/\/app\//)

  await page.goto('/app/simulador')
  await expect(page.getByRole('heading', { name: 'Simulador', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: /Contratación de personal/ }).click()
  await expect(page.getByRole('spinbutton', { name: 'Número de contrataciones' })).toHaveValue('1')
  await expect(page.getByRole('spinbutton', { name: 'Salario mensual por persona' })).toHaveValue('482')
  await expect(page.getByRole('spinbutton', { name: 'Meses completos con este empleador' })).toHaveCount(0)
  await expect(page.getByText(/Salario básico unificado.*482/)).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Número de contrataciones' }).fill('2')
  await page.getByRole('spinbutton', { name: 'Ingreso adicional mensual esperado por contratación' }).fill('1500')

  await page.getByRole('combobox', { name: /Aporte personal al IESS/ }).selectOption({ label: 'Lo asume la empresa' })

  // Fuera de rango: lo frena la UI antes de llamar al servidor.
  await page.getByRole('spinbutton', { name: 'Meses a simular' }).fill('6')
  await page.getByRole('button', { name: 'Ejecutar simulación' }).click()
  await expect(page.getByText('Debe estar entre 12 y 36.')).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Meses a simular' }).fill('12')

  const run = page.waitForResponse(
    (response) => response.url().includes('/simulations') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Ejecutar simulación' }).click()
  expect((await run).status()).toBe(201)
  await expect(page.getByText('Impacto neto en utilidad').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Desglose por rubros' })).toBeVisible()
  await expect(page.getByRole('rowheader', { name: 'Aporte personal que asume la empresa' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Dinero que necesitas cada mes' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Cómo se calcula' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Parámetros vigentes usados' })).toBeVisible()
  await expect(page.getByText('Meses con fondo de reserva aplicables')).toBeVisible()
  await expect(page.locator('li').filter({ hasText: 'Meses con fondo de reserva aplicables' }).getByText('0 meses')).toBeVisible()
  await expect(page.locator(
    'a[href="https://www.trabajo.gob.ec/wp-content/uploads/downloads/2026/01/ACUERDO-MINISTERIAL-MDT-2025-195.pdf#page=3"]',
  )).toBeVisible()
  await expect(page.getByText(/Riesgo/)).toHaveCount(0)

  await page.getByRole('button', { name: 'Nueva simulación' }).click()
  const history = page.getByRole('region', { name: 'Historial de simulaciones' })
  await expect(history.getByText('Contratación de personal')).toBeVisible()

  // El historial persiste: sobrevive a recargar la página.
  await page.reload()
  await expect(page.getByRole('region', { name: 'Historial de simulaciones' }).getByText('Contratación de personal')).toBeVisible()
  await page.getByRole('region', { name: 'Historial de simulaciones' }).getByRole('button', { name: 'Ver detalle' }).first().click()
  await expect(page).toHaveURL(/\/app\/simulador\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Contratación de personal', level: 1 })).toBeVisible()
  await expect(page.getByText('Valores usados')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Parámetros vigentes usados' })).toBeVisible()

  // Enlace directo al detalle tras recargar.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Contratación de personal', level: 1 })).toBeVisible()

  expect(pageErrors).toEqual([])
  expect(serverErrors).toEqual([])
})
