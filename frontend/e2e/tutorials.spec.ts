import { expect, test } from '@playwright/test'

const user = {
  user_id: 'tutorial-user-1',
  email: 'tutorials@example.test',
  nombres: 'Ana',
  apellidos: 'Empresa',
  telefono: '',
  pais: 'Ecuador',
  ciudad: 'Quito',
  role: 'EMPRESA',
  mfa_enabled: false,
  permissions: [],
  profile_state: 'EMPRESA_ACTIVA',
  active_company_id: 'company-1',
  collaborator_id: null,
}

const company = {
  id: 'company-1',
  ruc: '1792146739001',
  razon_social: 'SAFE Empresa Cia Ltda',
  nombre_comercial: 'SAFE Empresa',
  tipo_persona: 'JURIDICA',
  estructura_societaria: 'Compañía limitada',
  estructura_societaria_id: 'structure-1',
  actividad_economica_id: 'activity-1',
  estado: 'ACTIVA',
  is_active: true,
  regimen_tributario: 'GENERAL',
  actividad_economica_codigo: 'F4100',
  actividad_economica_nombre: 'Construcción',
  fecha_constitucion: '2020-01-15',
  numero_empleados: 12,
  tamano_empresa: 'PEQUENA',
  etapa_negocio: 'INICIO',
  lleva_contabilidad: true,
  agente_retencion: false,
  correo_empresarial: 'contacto@example.test',
  telefono_empresarial: '+593 2 555 0101',
  sitio_web: null,
  representante: { nombre: 'Ada Lovelace', cedula: '1710034065' },
  provincia: 'Pichincha',
  ciudad: 'Quito',
  direccion: 'Av. SAFE 123',
  created_at: '2026-01-15',
}

test('carga tutoriales, filtra y muestra errores recuperables de catálogo y video', async ({ page }) => {
  let tutorialCalls = 0
  const network: { path: string; status: number }[] = []
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })
  page.on('response', (response) => {
    if (new URL(response.url()).pathname === '/api/v1/me/tutorials') {
      network.push({ path: new URL(response.url()).pathname, status: response.status() })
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
    if (url.pathname === '/api/v1/me/tutorials') {
      tutorialCalls += 1
      if (tutorialCalls === 1) {
        await route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
      } else {
        await route.fulfill({
          json: [
            {
              id: 'tutorial-1', titulo: 'Carga financiera', descripcion: 'Registra saldos',
              categoria: 'Mi Plan', url_video: null, url_miniatura: null, duracion_segundos: 90,
              orden_visualizacion: 1, published_at: null, estado: 'PUBLICADO', audiencia: 'EMPRESA',
              recurso_disponible: false,
            },
            {
              id: 'tutorial-2', titulo: 'Calendario tributario', descripcion: 'Obligaciones',
              categoria: 'Primeros pasos', url_video: 'https://media.example/tutorial.mp4',
              url_miniatura: null, duracion_segundos: 65, orden_visualizacion: 2,
              published_at: null, estado: 'PUBLICADO', audiencia: 'EMPRESA', recurso_disponible: true,
            },
          ],
        })
      }
      return
    }
    await route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })

  await page.goto('/app/tutoriales')
  await expect(page.getByRole('alert')).toContainText('No pudimos cargar los tutoriales')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('heading', { name: 'Video tutoriales' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Carga financiera/ })).toContainText('Video no disponible')

  await page.getByRole('button', { name: 'Mi Plan', exact: true }).click()
  await expect(page.getByRole('button', { name: /Carga financiera/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Calendario tributario/ })).toHaveCount(0)

  await page.getByRole('button', { name: /Carga financiera/ }).click()
  await expect(page.getByRole('dialog')).toContainText('no tiene un video disponible')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Video tutoriales' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Carga financiera/ })).toBeVisible()
  expect(network).toEqual([
    { path: '/api/v1/me/tutorials', status: 503 },
    { path: '/api/v1/me/tutorials', status: 200 },
    { path: '/api/v1/me/tutorials', status: 200 },
  ])
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
