import { expect, test } from '@playwright/test'

const pdf = Buffer.from('%PDF-1.7\n1 0 obj<</Type/Catalog>>endobj\n%%EOF')

test('postulación conserva el borrador al volver de privacidad y permite reintentar', async ({ page }) => {
  let attempts = 0
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path.endsWith('/security/csrf-token')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ csrf_token: 'test-token' }) })
    }
    if (path.endsWith('/professional-applications')) {
      attempts += 1
      return route.fulfill(attempts === 1
        ? {
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: {
              code: 'PROFESSIONAL_APPLICATION_SCANNER_UNAVAILABLE',
              message: 'No pudimos validar los archivos. Intenta nuevamente más tarde.',
              field_errors: {},
            } }),
          }
        : {
            status: 201,
            contentType: 'application/json',
            body: JSON.stringify({
              id: '00000000-0000-4000-8000-000000000017',
              estado: 'PENDIENTE',
              created_at: '2026-12-05T10:00:00Z',
            }),
          })
    }
    if (path.endsWith('/public/plans')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    }
    if (path.endsWith('/auth/me')) {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Inicia sesión.' } }),
      })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  })

  await page.goto('/')
  await page.goto('/postulacion')
  await expect(page.getByRole('heading', { name: 'Postúlate como profesional colaborador' })).toBeVisible()

  await page.getByRole('button', { name: 'Siguiente' }).click()
  await expect(page.getByRole('alert')).toContainText('Completa los campos marcados')
  await expect(page.getByLabel('Nombres')).toHaveAttribute('aria-invalid', 'true')

  await page.getByLabel('Nombres').fill('Ada')
  await page.getByLabel('Apellidos').fill('Lovelace')
  await page.getByLabel('Correo electrónico').fill('ada@example.com')
  await page.getByLabel('Teléfono').fill('+593999111222')
  await page.getByRole('button', { name: 'Siguiente' }).click()

  await page.locator('#cv').setInputFiles({
    name: 'ada-cv.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  })
  await page.getByRole('button', { name: 'Siguiente' }).click()
  await page.getByLabel('Descripción profesional').fill('Asesoría tributaria a empresas.')
  await page.getByRole('button', { name: 'Revisar y enviar' }).click()
  await expect(page.getByText('ada@example.com')).toBeVisible()
  await expect(page.getByText('ada-cv.pdf')).toBeVisible()

  await page.getByRole('button', { name: 'Política de Privacidad' }).click()
  await expect(page).toHaveURL(/\/privacidad$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/postulacion$/)
  await expect(page.getByText('Ada Lovelace')).toBeVisible()
  await expect(page.getByText('ada-cv.pdf')).toBeVisible()

  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Enviar postulación' }).click()
  await expect(page.getByRole('alert')).toContainText('No pudimos validar los archivos')
  await expect(page.getByText('ada-cv.pdf')).toBeVisible()

  await page.getByRole('button', { name: 'Enviar postulación' }).click()
  await expect(page.getByRole('heading', { name: '¡Postulación enviada!' })).toBeVisible()
  expect(attempts).toBe(2)
})
