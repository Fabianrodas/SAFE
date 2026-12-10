import { expect, test } from '@playwright/test'

const user = {
  user_id: 'financial-schema-user-1', email: 'schema@example.test', nombres: 'Ana',
  apellidos: 'Empresa', telefono: '', pais: 'Ecuador', ciudad: 'Quito', role: 'EMPRESA',
  mfa_enabled: false, permissions: [], profile_state: 'EMPRESA_ACTIVA',
  active_company_id: 'company-1', collaborator_id: null,
}

const company = {
  id: 'company-1', ruc: '1792146739001', razon_social: 'SAFE Empresa Cia Ltda',
  nombre_comercial: 'SAFE Empresa', tipo_persona: 'JURIDICA',
  estructura_societaria: 'Compañía limitada', estructura_societaria_id: 'structure-1',
  actividad_economica_id: 'activity-1', estado: 'ACTIVA', is_active: true,
  regimen_tributario: 'GENERAL', actividad_economica_codigo: 'F4100',
  actividad_economica_nombre: 'Construcción', fecha_constitucion: '2020-01-15',
  numero_empleados: 12, tamano_empresa: 'PEQUENA', etapa_negocio: 'INICIO',
  lleva_contabilidad: true, agente_retencion: false, correo_empresarial: 'contacto@example.test',
  telefono_empresarial: '+593 2 555 0101', sitio_web: null,
  representante: { nombre: 'Ada Lovelace', cedula: '1710034065' }, provincia: 'Pichincha',
  ciudad: 'Quito', direccion: 'Av. SAFE 123', created_at: '2026-01-15',
}

test('el wizard genera campos desde el esquema activo y recupera fallos de carga', async ({ page }) => {
  let schemaCalls = 0
  const responses: number[] = []
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === '/api/v1/me/financial-input-schema') {
      responses.push(response.status())
    }
  })

  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: { user } })
      return
    }
    if (url.pathname === '/api/v1/companies') {
      await route.fulfill({ json: [company] })
      return
    }
    if (url.pathname === '/api/v1/me/financial-input-schema') {
      schemaCalls += 1
      if (schemaCalls === 1) {
        await route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
      } else {
        await route.fulfill({
          json: {
            empresa_id: 'company-1', cluster: 'MANUFACTURA',
            conceptos: [{
              id: 'concept-1', codigo: 'EFECTIVO', nombre: 'Efectivo según configuración',
              descripcion: null, bloque: 'ACTIVO', tipo_dato: 'NUMERICO', unidad: 'USD',
              obligatorio: true, regla_validacion: { min: 0 }, orden_visualizacion: 10,
            }],
          },
        })
      }
      return
    }
    await route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/financiero/nuevo')
  await expect(page.getByRole('alert')).toContainText('No pudimos cargar los campos financieros')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  await expect(page.getByText('Efectivo según configuración')).toHaveCount(0)

  await page.locator('#nc-periodo-anio').selectOption('2026')
  await page.locator('#nc-periodo').selectOption('09')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('spinbutton', { name: /Efectivo según configuración/ })).toBeVisible()
  await expect(page.getByLabel('Cuentas por cobrar')).toHaveCount(0)
  await page.getByRole('spinbutton', { name: /Efectivo según configuración/ }).fill('42')
  expect(responses).toEqual([503, 200])
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Nueva carga financiera' })).toBeVisible()
  await page.locator('#nc-periodo-anio').selectOption('2026')
  await page.locator('#nc-periodo').selectOption('09')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('spinbutton', { name: /Efectivo según configuración/ })).toBeVisible()
  expect(responses).toEqual([503, 200, 200])
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
