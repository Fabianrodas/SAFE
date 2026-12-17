import { expect, test } from '@playwright/test'

const email = process.env.SAFE_E2E_COMPANY_EMAIL
const password = process.env.SAFE_E2E_COMPANY_PASSWORD
const sectorCode = process.env.SAFE_E2E_SECTOR_INDICATOR_CODE
const sectorName = process.env.SAFE_E2E_SECTOR_INDICATOR_NAME

test('calcula, deja elegir y conserva un indicador sectorial al recargar', async ({ page }) => {
  test.skip(!email || !password || !sectorCode || !sectorName, 'requiere el fixture sectorial temporal')
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL(/\/app\//)

  await page.goto('/app/indicadores/principales')
  await expect(page.getByRole('heading', { name: 'Indicadores principales', level: 1 })).toBeVisible()
  const disponibles = page.locator('li').filter({ hasText: sectorName! }).last()
  await expect(disponibles).toBeVisible()
  await page.getByRole('button', { name: 'Quitar indicador' }).last().click()
  await disponibles.getByRole('button', { name: 'Agregar' }).click()

  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/main-indicators') && response.request().method() === 'PUT',
  )
  await page.getByRole('button', { name: 'Guardar' }).click()
  expect((await saved).status()).toBe(200)
  const selected = page.locator('ol').first()
  await expect(selected).toContainText(sectorCode!)

  await page.reload()
  await expect(page.locator('ol').first()).toContainText(sectorCode!)
  const selectedIndicator = page
    .locator('ol')
    .first()
    .locator('li')
    .filter({ hasText: sectorCode! })
  const formula = selectedIndicator.getByText('Regla usada · v1.0', { exact: true })
  await formula.click()
  await expect(page.locator('ol').first()).toContainText('Fórmula: Efectivo y equivalentes ÷ 10')

  await page.goto('/app/indicadores')
  const result = page.locator(`figure[data-codigo="${sectorCode}"]`)
  await expect(result).toBeVisible()
  await expect(result).toContainText('10,00 veces')

  await page.goto('/app/indicadores/todos')
  const allRow = page.getByRole('row').filter({ hasText: sectorName! })
  await expect(allRow).toBeVisible()
  await allRow.getByText('Regla usada · v1.0', { exact: true }).click()
  await expect(allRow).toContainText('Fórmula: Efectivo y equivalentes ÷ 10')
  expect(pageErrors).toEqual([])
})
