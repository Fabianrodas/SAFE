import { expect, test } from '@playwright/test'

type MockRule = {
  id: string
  nombre: string
  descripcion: string
  obligacion_id: string
  norma_legal_id: string
  formula_fecha: string
  formula_monto: string
  vigente_desde: string
  vigente_hasta?: string | null
  prioridad: number
  activo: boolean
  estado_publicacion: 'BORRADOR' | 'EN_REVISION' | 'PUBLICADA'
  revision_aprobada: boolean
  revision_solicitada_por: string | null
  revisada_por: string | null
  publicada_por: string | null
  publicada_en: string | null
}

test('admin revisa fecha y monto y publica una regla sin cerrar antes la versión vigente', async ({ page }) => {
  const currentRule: MockRule = {
    id: 'rule-next',
    nombre: 'IVA mensual 2027',
    descripcion: 'Regla nueva en validación',
    obligacion_id: 'obligation-iva',
    norma_legal_id: 'norm-iva',
    formula_fecha: 'noveno_digito_del_ruc',
    formula_monto: 'iva_periodo',
    vigente_desde: '2027-01-01',
    prioridad: 1,
    activo: true,
    estado_publicacion: 'BORRADOR',
    revision_aprobada: false,
    revision_solicitada_por: null,
    revisada_por: null,
    publicada_por: null,
    publicada_en: null,
  }
  const requests: string[] = []
  let predecessorEndDate: string | null = null
  let stepUpUntil: string | null = null

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const path = url.pathname
    requests.push(`${method} ${path}`)

    if (path.endsWith('/security/csrf-token')) {
      await route.fulfill({ json: { csrf_token: 'e2e-csrf' } })
      return
    }
    if (path.endsWith('/auth/me')) {
      await route.fulfill({ status: 401, json: { error: { code: 'AUTH_REQUIRED', message: 'Inicia sesión.' } } })
      return
    }
    if (path.endsWith('/auth/login') && method === 'POST') {
      await route.fulfill({
        json: {
          user: {
            user_id: 'admin-e2e', email: 'admin@safe.ec', nombres: 'Admin', apellidos: 'SAFE',
            telefono: '', pais: 'Ecuador', ciudad: 'Quito', role: 'ADMIN', mfa_enabled: true,
            permissions: ['ADMIN_ACCESS'], profile_state: 'ACTIVO', active_company_id: null, collaborator_id: null,
          },
        },
      })
      return
    }
    if (path.endsWith('/admin/me/authorization') && method === 'GET') {
      await route.fulfill({ json: { permissions: ['ADMIN_ACCESS'], step_up_valid_until: stepUpUntil } })
      return
    }
    if (path.endsWith('/admin/step-up') && method === 'POST') {
      stepUpUntil = new Date(Date.now() + 10 * 60_000).toISOString()
      await route.fulfill({ json: { permissions: ['ADMIN_ACCESS'], step_up_valid_until: stepUpUntil } })
      return
    }
    if (path.endsWith('/admin/security-alerts')) {
      await route.fulfill({ json: { items: [] } })
      return
    }
    if (path.endsWith('/admin/normative-catalog') && method === 'GET') {
      const published = {
        id: 'rule-current', nombre: 'IVA mensual vigente', descripcion: 'Regla aplicada',
        obligacion_id: 'obligation-iva', norma_legal_id: 'norm-iva',
        vigente_desde: '2026-01-01', vigente_hasta: predecessorEndDate,
        prioridad: 1, activo: true, estado_publicacion: 'PUBLICADA', revision_aprobada: true,
      }
      await route.fulfill({
        json: {
          norms: [{ id: 'norm-iva', nombre: 'Norma del IVA', tipo: 'RESOLUCION', institucion: 'SRI', estado: 'VIGENTE', url_fuente: 'https://www.sri.gob.ec/' }],
          obligations: [{ id: 'obligation-iva', codigo: 'IVA_MENSUAL', nombre: 'Declaración mensual de IVA', periodicidad: 'MENSUAL', activo: true, estado_reglas: 'PUBLICADA' }],
          rules: [published, currentRule],
          parameters: [], audits: [], formulas_require_expert_review: true, current_date: '2026-12-04',
        },
      })
      return
    }
    if (path.endsWith('/catalogs/company-onboarding')) {
      await route.fulfill({ json: { actividades_economicas: [], estructuras_societarias: [], tipos_contribuyente: [] } })
      return
    }
    if (path.endsWith('/admin/financial-catalog')) {
      await route.fulfill({ json: { concepts: [], cluster_concepts: [], magnitudes: [], indicators: [], cluster_indicators: [], benchmarks: [], clusters: [], audits: [], current_date: '2026-12-04' } })
      return
    }
    if (path.endsWith('/admin/simulation-catalog')) {
      await route.fulfill({ json: { scenarios: [], variables: [], results: [], audits: [], current_date: '2026-12-04' } })
      return
    }

    if (path.endsWith('/submit-review') && method === 'POST') {
      currentRule.estado_publicacion = 'EN_REVISION'
      currentRule.revision_solicitada_por = 'admin-e2e'
      await route.fulfill({ json: currentRule })
      return
    }
    if (path.endsWith('/review') && method === 'POST') {
      const payload = request.postDataJSON() as { formula_fecha_validada: boolean; formula_monto_validada: boolean }
      expect(payload.formula_fecha_validada).toBe(true)
      expect(payload.formula_monto_validada).toBe(true)
      currentRule.revision_aprobada = true
      currentRule.revisada_por = 'admin-e2e'
      await route.fulfill({ json: currentRule })
      return
    }
    if (path.endsWith('/publish') && method === 'POST') {
      currentRule.estado_publicacion = 'PUBLICADA'
      currentRule.publicada_por = 'admin-e2e'
      currentRule.publicada_en = new Date().toISOString()
      predecessorEndDate = '2026-12-31'
      await route.fulfill({ json: currentRule })
      return
    }

    await route.fulfill({ status: 404, json: { error: { code: 'NOT_MOCKED', message: `Sin respuesta E2E: ${method} ${path}` } } })
  })

  await page.goto('/login')
  await page.getByLabel('Correo electrónico').fill('admin@safe.ec')
  await page.locator('#login-password').fill('SAFE-E2E-Password-2026!')
  const loginResponse = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/login'))
  await page.getByRole('button', { name: 'Ingresar' }).click()
  expect((await loginResponse).status()).toBe(200)
  await expect(page.getByRole('link', { name: 'Parámetros normativos' })).toBeVisible()
  await page.getByRole('link', { name: 'Parámetros normativos' }).click()
  await expect(page.getByRole('heading', { name: 'Parámetros normativos' })).toBeVisible()

  await page.getByLabel('Categoría').selectOption({ label: 'Reglas de obligación' })
  await expect(page.getByRole('row').filter({ hasText: 'IVA mensual 2027' })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'IVA mensual vigente' })).toContainText('1 ene 2026')

  await page.getByRole('button', { name: 'Enviar regla a revisión' }).click()
  await page.getByLabel('Qué debe revisarse').fill('Validar la fuente y los dos cálculos antes de publicar.')
  await page.getByLabel('Código de autenticación').fill('123456')
  await page.getByRole('button', { name: 'Enviar a revisión' }).click()
  await expect(page.getByRole('button', { name: 'Revisar' })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'IVA mensual vigente' })).toContainText('1 ene 2026')
  await expect(page.getByRole('row').filter({ hasText: 'IVA mensual vigente' })).not.toContainText('31 dic 2026')

  await page.getByRole('button', { name: 'Revisar' }).click()
  await page.getByLabel('Confirmo que revisé la fórmula de fecha').check()
  await page.getByLabel('Confirmo que revisé la fórmula de monto').check()
  await page.getByLabel('Motivo de la decisión').fill('Fórmulas contrastadas con la norma vigente y la tabla publicada.')
  await page.getByLabel('Código de autenticación').fill('123456')
  await page.getByRole('button', { name: 'Aprobar revisión' }).click()
  await expect(page.getByRole('button', { name: 'Publicar' })).toBeVisible()

  await page.getByRole('button', { name: 'Publicar' }).click()
  await page.getByLabel('Motivo de la decisión').fill('Publicación autorizada para la fecha de vigencia declarada.')
  await page.getByLabel('Código de autenticación').fill('123456')
  const publishedCatalog = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/admin/normative-catalog')
      && response.request().method() === 'GET',
  )
  await page.getByRole('button', { name: 'Publicar regla' }).click()
  const catalogAfterPublish = await publishedCatalog
  const publishedRules = (await catalogAfterPublish.json() as { rules: MockRule[] }).rules
  await expect(page.getByRole('row').filter({ hasText: 'IVA mensual 2027' })).toContainText('Publicada')
  expect(publishedRules.find((rule) => rule.id === 'rule-current')?.vigente_hasta).toBe('2026-12-31')
  expect(requests.filter((item) => item.includes('/admin/normative-catalog/rules/'))).toHaveLength(3)
})
