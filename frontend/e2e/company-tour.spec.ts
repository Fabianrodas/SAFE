import { expect, test } from '@playwright/test'

const user = {
  user_id: 'tour-user-1',
  email: 'tour@example.test',
  nombres: 'Ana',
  apellidos: 'Tour',
  telefono: '',
  pais: 'Ecuador',
  ciudad: 'Quito',
  role: 'EMPRESA',
  mfa_enabled: false,
  permissions: [],
  profile_state: 'SIN_EMPRESA',
  active_company_id: null,
  collaborator_id: null,
}

const tourMarker = {
  mode: 'TOUR',
  is_demo: true,
  read_only: true,
  dataset: 'frontend/src/portal/data/semilla-portal.ts',
  notice: 'Datos ficticios de referencia; no representan una empresa real.',
}

test('Tour etiqueta datos, bloquea mutaciones y recupera errores de contexto', async ({ page }) => {
  let companiesCalls = 0
  let allowTour = false
  const writes: string[] = []
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const httpErrors: { path: string; status: number }[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })
  page.on('response', (response) => {
    if (response.status() >= 400) {
      httpErrors.push({ path: new URL(response.url()).pathname, status: response.status() })
    }
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET') writes.push(`${request.method()} ${url.pathname}`)
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: { user } })
      return
    }
    if (url.pathname === '/api/v1/companies' && request.method() === 'GET') {
      companiesCalls += 1
      if (!allowTour) {
        await route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
      } else {
        await route.fulfill({ json: [] })
      }
      return
    }
    if (url.pathname === '/api/v1/tour/company-demo') {
      await route.fulfill({ json: tourMarker })
      return
    }
    if (url.pathname === '/api/v1/catalogs/company-onboarding') {
      await route.fulfill({
        json: {
          tipos_persona: [],
          regimenes_tributarios: [],
          actividades_economicas: [],
          estructuras_societarias: [],
          tipos_contribuyente: [],
          provincias: [],
          opciones_booleanas: [],
        },
      })
      return
    }
    // Lecturas auxiliares del portal (tema y plan) que no afectan al Tour.
    if (url.pathname === '/api/v1/public/plans') {
      await route.fulfill({ json: [] })
      return
    }
    if (url.pathname === '/api/v1/account/preferences' && request.method() === 'GET') {
      await route.fulfill({
        json: {
          notificaciones_internas: true,
          notificaciones_correo: true,
          recordatorios_tributarios: true,
          notificaciones_contacto: true,
          notificaciones_suscripcion: true,
          frecuencia_resumen: 'NINGUNA',
          modo_guiado: false,
        },
      })
      return
    }
    await route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/dashboard')
  await expect(page.locator('aside[role="status"]')).toContainText('No pudimos confirmar')
  await expect(page.locator('main')).toHaveAttribute('inert', '')
  allowTour = true
  await page.getByRole('button', { name: 'Reintentar' }).click()

  await expect(page.locator('aside[role="status"]')).toContainText('Modo Tour')
  await expect(page.locator('aside[role="status"]')).toContainText('ficticios y referenciales')
  await expect(page.locator('main')).toHaveAttribute('inert', '')
  await expect(page.getByText('Modo Tour · Referencial')).toBeVisible()

  await page.locator('a[href="/app/empresa"]').click()
  await expect(page.getByRole('heading', { name: 'Textiles Andina S.A.' })).toBeVisible()
  const edit = page.getByRole('button', { name: /editar empresa/i })
  await expect(edit).toBeVisible()
  await edit.click({ force: true })
  await expect(page).toHaveURL(/\/app\/empresa$/)
  await page.getByRole('button', { name: 'Registrar empresa' }).click()
  await expect(page).toHaveURL(/\/app\/empresa\/registrar$/)
  await expect(page.locator('main')).not.toHaveAttribute('inert', '')
  expect(writes).toEqual([])
  expect(companiesCalls).toBeGreaterThanOrEqual(2)
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
  expect(httpErrors.every((error) => error.path === '/api/v1/companies' && error.status === 503)).toBe(true)
})
