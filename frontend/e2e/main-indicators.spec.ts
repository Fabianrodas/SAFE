import { expect, test } from '@playwright/test'

// Los indicadores principales se guardan por empresa en el servidor (antes se
// perdían al recargar).
const email = process.env.SAFE_E2E_COMPANY_EMAIL
const password = process.env.SAFE_E2E_COMPANY_PASSWORD

test('la selección de indicadores principales sobrevive a recargar', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py')
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL(/\/app\//)

  await page.goto('/app/indicadores/principales')
  await expect(page.getByRole('heading', { name: 'Indicadores principales', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Quitar indicador' })).toHaveCount(4)
  await page.getByRole('button', { name: 'Quitar indicador' }).first().click()
  const firstAvailable = page.getByRole('button', { name: 'Agregar' }).first()
  const chosenCard = firstAvailable.locator('xpath=..')
  const chosenCode = (await chosenCard.locator('span.font-mono').textContent())?.trim()
  await firstAvailable.click()

  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/main-indicators') && response.request().method() === 'PUT',
  )
  await page.getByRole('button', { name: 'Guardar' }).click()
  expect((await saved).status()).toBe(200)
  await expect(page.getByText('Guardado.')).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: 'Quitar indicador' })).toHaveCount(4)
  await expect(page.getByText(`· ${chosenCode}`)).toBeVisible()
  expect(pageErrors).toEqual([])
})
