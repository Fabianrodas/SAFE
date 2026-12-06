import { expect, test } from '@playwright/test'

const privacyNotice = {
  id: '00000000-0000-4000-8000-000000000002',
  type: 'PRIVACIDAD',
  title: 'Política de Privacidad',
  version: '1.0',
  content: 'Aviso vigente',
  url: '/privacidad',
  published_on: '2026-08-05',
  effective_from: '2026-08-05',
  effective_until: null,
}

const plans = [
  {
    codigo: 'ESENCIAL', nombre: 'Plan Esencial', descripcion: 'Para empezar', precio_mensual: '29.00',
    moneda: 'USD', dias_prueba: 0, nivel_soporte: 'GENERAL', limits: { EMPRESAS: 1 }, modules: [],
  },
  {
    codigo: 'CRECIMIENTO', nombre: 'Plan Crecimiento', descripcion: 'Para crecer', precio_mensual: '59.00',
    moneda: 'USD', dias_prueba: 0, nivel_soporte: 'PRIORITARIO', limits: { EMPRESAS: 3 }, modules: [],
  },
  {
    codigo: 'CORPORATIVO', nombre: 'Plan Corporativo', descripcion: 'Para equipos', precio_mensual: '119.00',
    moneda: 'USD', dias_prueba: 0, nivel_soporte: 'PRIORITARIO_DEDICADO', limits: { EMPRESAS: 10 }, modules: [],
  },
]

test('contacto conserva el borrador al volver de Privacidad y confirma solo cuando se guarda', async ({ page }) => {
  let submissionCount = 0
  const idempotencyKeys: string[] = []
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ status: 401, json: { error: { code: 'AUTH_REQUIRED' } } })
    } else if (url.pathname === '/api/v1/legal/documents/current') {
      await route.fulfill({ json: [privacyNotice] })
    } else if (url.pathname === '/api/v1/security/csrf-token') {
      await route.fulfill({ json: { csrf_token: 'csrf-e2e' } })
    } else if (url.pathname === '/api/v1/public/contact-requests' && request.method() === 'POST') {
      submissionCount += 1
      const idempotencyKey = request.headers()['idempotency-key']!
      expect(idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i)
      idempotencyKeys.push(idempotencyKey)
      expect(request.headers()['x-csrf-token']).toBe('csrf-e2e')
      const payload = request.postDataJSON()
      expect(payload.documento_privacidad_id).toBe(privacyNotice.id)
      expect(payload.consentimiento_privacidad).toBe(true)
      if (submissionCount === 1) {
        await route.fulfill({
          status: 503,
          json: { error: { code: 'CONTACT_TEMPORARILY_UNAVAILABLE', message: 'No pudimos registrar tu consulta. Intenta nuevamente.' } },
        })
        return
      }
      await route.fulfill({
        status: 201,
        json: {
          solicitud_id: 'contact-request-e2e',
          estado: 'RECIBIDA',
          recibida_en: '2026-12-05T10:00:00Z',
          correo_notificado: false,
        },
      })
    } else {
      await route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
    }
  })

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
  await expect(page.getByRole('alert')).toContainText('No pudimos registrar tu consulta')
  await expect(page.getByLabel('Nombres')).toHaveValue('María')

  await page.getByRole('button', { name: 'Política de Privacidad' }).click()
  await page.goBack()
  await expect(page.getByLabel('Nombres')).toHaveValue('María')
  await page.getByRole('button', { name: 'Enviar mensaje' }).click()

  await expect(page.getByRole('status')).toContainText('contact-request-e2e')
  await expect(page.getByRole('status')).toContainText('no se envió un correo automático')
  expect(submissionCount).toBe(2)
  expect(idempotencyKeys[1]).toBe(idempotencyKeys[0])
})

test('el CTA público conserva el plan y lleva al registro de una cuenta nueva', async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ status: 401, json: { error: { code: 'AUTH_REQUIRED' } } })
    } else if (url.pathname === '/api/v1/public/plans') {
      await route.fulfill({ json: plans })
    } else {
      await route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
    }
  })

  await page.goto('/planes')
  const growthPlan = page.getByRole('heading', { name: 'Plan Crecimiento', exact: true })
    .locator('xpath=ancestor::article[1]')
  await growthPlan.getByRole('button', { name: 'Empezar con este plan' }).click()

  await expect(page).toHaveURL(/\/signup\?plan=CRECIMIENTO$/)
  await expect(page.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible()
  await expect.poll(() => page.evaluate(
    () => window.sessionStorage.getItem('safe:company-onboarding-plan-intent'),
  )).toBe('CRECIMIENTO')
})
