import { expect, test } from '@playwright/test'

test('contacto conserva el borrador al volver de Privacidad y no finge haberlo enviado', async ({ page }) => {
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ status: 401, json: { error: { code: 'AUTH_REQUIRED' } } }),
  )
  await page.goto('/contacto')
  await page.getByLabel('Nombres').fill('María')
  await page.getByLabel('Apellidos').fill('Cedeño')
  await page.getByLabel('Nombre de la empresa').fill('Taller Andino')
  await page.getByLabel('Correo electrónico').fill('maria@example.ec')
  await page.getByLabel('Cuéntanos más (opcional)').fill('Quiero revisar mis finanzas.')

  await page.getByRole('button', { name: 'Política de Privacidad' }).click()
  await expect(page).toHaveURL(/\/privacidad$/)
  await page.goBack()

  await expect(page.getByLabel('Nombres')).toHaveValue('María')
  await expect(page.getByLabel('Cuéntanos más (opcional)')).toHaveValue('Quiero revisar mis finanzas.')
  await page.getByRole('checkbox').last().check()
  await page.getByRole('button', { name: 'Enviar mensaje' }).click()

  await expect(page.getByRole('alert')).toContainText('No se envió ni se guardó tu consulta.')
  await expect(page.getByText('¡Mensaje enviado!')).toHaveCount(0)
})
