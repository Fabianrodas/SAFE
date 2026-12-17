import { expect, test } from '@playwright/test'

// Carga real contra el servidor: dos archivos con formato de contador, una cuenta desconocida
// y un estado de resultados acumulado desde enero.
const email = process.env.SAFE_E2E_COMPANY_EMAIL
const password = process.env.SAFE_E2E_COMPANY_PASSWORD

const BALANCE = [
  'EMPRESA DE PRUEBA', 'Balance general', 'Cuenta;Ene 2025;Feb 2025',
  'Activo corriente', 'Caja y bancos;1.000,00;1.500,50', 'Fideicomiso Norte;200,00;200,00',
  'Total activo;1.200,00;1.700,50',
  'Pasivo corriente', 'Proveedores;300,00;300,00',
  'Patrimonio', 'Capital social;500,00;500,00', 'Utilidad del ejercicio;400,00;900,50',
].join('\n')
const RESULTADOS = [
  'Cuenta;Ene 2025;Feb 2025', 'Ventas;900,00;2.000,50', 'Costo de ventas;300,00;700,00',
  'Gastos administrativos;200,00;400,00', 'Utilidad neta;400,00;900,50',
].join('\n')

test('la empresa sube sus estados, asigna una cuenta y confirma dos meses', async ({ page }) => {
  test.skip(!email || !password, 'run backend/tests/e2e/run_collaborator_browser.py')
  test.setTimeout(60_000)
  const errores: string[] = []
  page.on('pageerror', (error) => errores.push(error.message))

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill(email!)
  await page.locator('#login-password').fill(password!)
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await page.waitForURL(/\/app\//)
  await page.goto('/app/financiero')
  await page.getByRole('button', { name: 'Subir archivo' }).click()

  const descarga = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar plantilla' }).click()
  expect((await descarga).suggestedFilename()).toBe('safe-estados-financieros.xlsx')

  await page.getByLabel('Elegir archivos').setInputFiles([
    { name: 'balance.csv', mimeType: 'text/csv', buffer: Buffer.from(BALANCE, 'latin1') },
    { name: 'resultados.csv', mimeType: 'text/csv', buffer: Buffer.from(RESULTADOS) },
  ])
  await page.getByRole('button', { name: 'Leer archivos' }).click()
  await page.getByText('Lo acumulado desde enero').click()

  await expect(page.getByRole('heading', { name: 'Cuentas por asignar (1)' })).toBeVisible()
  await page.getByRole('button', { name: 'Usar Otros activos corrientes' }).click()
  await expect(page.getByText('Todas las cuentas tienen un rubro.')).toBeVisible()
  await page.getByRole('checkbox', { name: /Poner en 0/ }).check()

  await page.getByRole('button', { name: 'Revisar Febrero de 2025' }).click()
  await expect(page.getByLabel('Ingresos operacionales')).toHaveValue('1100.50')
  await page.getByRole('button', { name: 'Guardar y confirmar 2 meses listos' }).click()
  await expect(page.getByRole('heading', { name: 'Tus datos están guardados' })).toBeVisible()
  await page.getByRole('button', { name: 'Ver estados financieros' }).click()
  await expect(page.getByRole('button', { name: 'Ver periodo Febrero de 2025' })).toBeVisible()
  expect(errores).toEqual([])
})
