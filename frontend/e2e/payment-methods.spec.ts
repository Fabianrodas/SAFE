import { expect, test } from '@playwright/test'

const user = {
  user_id: 'payment-user-1', email: 'payments@example.test', nombres: 'Ana', apellidos: 'Empresa',
  telefono: '', pais: 'Ecuador', ciudad: 'Quito', role: 'EMPRESA', mfa_enabled: false,
  permissions: [], profile_state: 'EMPRESA_ACTIVA', active_company_id: 'company-1', collaborator_id: null,
}
const company = {
  id: 'company-1', ruc: '1792146739001', razon_social: 'SAFE Empresa Cia Ltda', nombre_comercial: 'SAFE Empresa',
  tipo_persona: 'JURIDICA', estructura_societaria: 'Compañía limitada', estructura_societaria_id: 'structure-1',
  actividad_economica_id: 'activity-1', estado: 'ACTIVA', is_active: true, regimen_tributario: 'GENERAL',
  actividad_economica_codigo: 'F4100', actividad_economica_nombre: 'Construcción', fecha_constitucion: '2020-01-15',
  numero_empleados: 12, tamano_empresa: 'PEQUENA', etapa_negocio: 'INICIO', lleva_contabilidad: true,
  agente_retencion: false, correo_empresarial: 'contacto@example.test', telefono_empresarial: '+593 2 555 0101',
  sitio_web: null, representante: { nombre: 'Ada Lovelace', cedula: '1710034065' }, provincia: 'Pichincha',
  ciudad: 'Quito', direccion: 'Av. SAFE 123', created_at: '2026-01-15',
}
type Method = {
  id: string; tipo: string; marca: string; ultimos_cuatro: string; mes_expiracion: number
  anio_expiracion: number; predeterminado: boolean; estado: 'ACTIVO'
}

// Los métodos de pago solo se gestionan con una suscripción real (no simulada) vigente.
const subscription = {
  estado: 'ACTIVA', fecha_inicio: '2026-09-01', fecha_fin: '2026-10-01', proxima_renovacion: '2026-10-01',
  renovacion_automatica: true, fecha_cancelacion: null,
  plan: { codigo: 'ESENCIAL', nombre: 'Plan Esencial', precio_mensual: '29.00', moneda: 'USD', dias_prueba: 7 },
  proximo_plan: null, cambio_plan_efectivo_en: null, has_entitlements: true,
}

async function setup(page, handle: (method: string, path: string, body: unknown) => unknown) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/me/subscription' && request.method() === 'GET') {
      await route.fulfill({ json: subscription })
      return
    }
    const response = handle(request.method(), url.pathname, request.postDataJSON?.() ?? null)
    if (response === undefined) {
      await route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'No encontrado' } } })
      return
    }
    if (response instanceof Response) {
      await route.fulfill({ status: response.status, json: await response.json() })
      return
    }
    await route.fulfill({ json: response })
  })
}

test('persiste tokenización, default y expiración, sin mostrar datos sensibles', async ({ page }) => {
  let methods: Method[] = []
  let nextId = 1
  const received: string[] = []
  const runtimeErrors: string[] = []
  const listMethods = () => [...methods].sort((left, right) => Number(right.predeterminado) - Number(left.predeterminado))
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  await setup(page, (method, path, body) => {
    if (path === '/api/v1/auth/me') return { user }
    if (path === '/api/v1/companies') return [company]
    if (path === '/api/v1/security/csrf-token') return { csrf_token: 'csrf-payment' }
    if (path === '/api/v1/me/payment-methods' && method === 'GET') return listMethods()
    if (path === '/api/v1/me/payment-methods' && method === 'POST') {
      const card = body as { pan: string; cvc: string; mes_expiracion: number; anio_expiracion: number }
      received.push(JSON.stringify(card))
      const created: Method = {
        id: `method-${nextId++}`, tipo: 'Tarjeta de crédito', marca: card.pan.startsWith('4') ? 'Visa' : 'Mastercard',
        ultimos_cuatro: card.pan.slice(-4), mes_expiracion: card.mes_expiracion,
        anio_expiracion: card.anio_expiracion, predeterminado: methods.length === 0, estado: 'ACTIVO',
      }
      methods = [...methods, created]
      return listMethods()
    }
    if (path.endsWith('/default') && method === 'PATCH') {
      const id = path.split('/').at(-2)
      methods = methods.map((item) => ({ ...item, predeterminado: item.id === id }))
      return listMethods()
    }
    if (path.endsWith('/expiration') && method === 'PATCH') {
      const id = path.split('/').at(-2)
      const date = body as { mes_expiracion: number; anio_expiracion: number }
      methods = methods.map((item) => item.id === id ? { ...item, ...date } : item)
      return listMethods()
    }
    if (path.startsWith('/api/v1/me/payment-methods/') && method === 'DELETE') {
      if (methods.length <= 1) return new Response(JSON.stringify({ error: { code: 'LAST_PAYMENT_METHOD', message: 'Agrega otro método de pago antes de eliminar este.' } }), { status: 409 })
      const id = path.split('/').at(-1)
      const wasDefault = methods.some((item) => item.id === id && item.predeterminado)
      methods = methods.filter((item) => item.id !== id)
      if (wasDefault && methods[0]) methods = methods.map((item, index) => ({ ...item, predeterminado: index === 0 }))
      return listMethods()
    }
    return undefined
  })

  await page.goto('/app/plan/metodos-pago')
  await page.getByRole('button', { name: 'Agregar método' }).click()
  await page.getByLabel('Número de tarjeta', { exact: true }).fill('4242 4242 4242 4242')
  await page.getByLabel('Mes de expiración', { exact: true }).selectOption('09')
  await page.getByLabel('Año de expiración', { exact: true }).selectOption('32')
  await page.getByLabel('CVC', { exact: true }).fill('987')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('Visa terminada en 4242', { exact: true })).toBeVisible()
  await expect(page.getByText('4242 4242 4242 4242')).toHaveCount(0)
  await expect(page.getByText('987')).toHaveCount(0)

  await page.getByRole('button', { name: 'Agregar método' }).click()
  await page.getByLabel('Número de tarjeta', { exact: true }).fill('5555 5555 5555 4444')
  await page.getByLabel('Mes de expiración', { exact: true }).selectOption('10')
  await page.getByLabel('Año de expiración', { exact: true }).selectOption('33')
  await page.getByLabel('CVC', { exact: true }).fill('456')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('Mastercard terminada en 4444', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Hacer predeterminado' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Mastercard terminada en 4444' })).toContainText('Predeterminada')
  await page.getByRole('button', { name: 'Editar expiración' }).first().click()
  const editDialog = page.getByRole('dialog', { name: 'Editar expiración de la tarjeta' })
  await editDialog.getByLabel('Mes de expiración', { exact: true }).selectOption('11')
  await editDialog.getByLabel('Año de expiración', { exact: true }).selectOption('33')
  await editDialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('11/2033')).toBeVisible()
  await page.getByRole('button', { name: 'Eliminar' }).first().click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Visa terminada en 4242' })).toContainText('Predeterminada')
  await expect(page.getByText('Mastercard terminada en 4444', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Eliminar' }).click()
  await expect(page.getByRole('alert')).toContainText('Agrega otro método de pago')
  await expect(page.getByText('Visa terminada en 4242', { exact: true })).toBeVisible()

  await page.reload()
  await expect(page.getByText('Visa terminada en 4242', { exact: true })).toBeVisible()
  expect(received).toEqual([
    JSON.stringify({ pan: '4242424242424242', cvc: '987', mes_expiracion: 9, anio_expiracion: 2032, tipo: 'Tarjeta de crédito' }),
    JSON.stringify({ pan: '5555555555554444', cvc: '456', mes_expiracion: 10, anio_expiracion: 2033, tipo: 'Tarjeta de crédito' }),
  ])
  expect(JSON.stringify(methods)).not.toContain('token')
  expect(runtimeErrors).toEqual([])
})

test('recupera un fallo temporal al cargar métodos de pago', async ({ page }) => {
  let failed = false
  await setup(page, (method, path) => {
    if (path === '/api/v1/auth/me') return { user }
    if (path === '/api/v1/companies') return [company]
    if (path === '/api/v1/security/csrf-token') return { csrf_token: 'csrf-payment' }
    if (path === '/api/v1/me/payment-methods' && method === 'GET') {
      if (!failed) {
        failed = true
        return new Response(JSON.stringify({ error: { code: 'TEMPORARY_FAILURE' } }), { status: 503 })
      }
      return []
    }
    return undefined
  })

  await page.goto('/app/plan/metodos-pago')
  await expect(page.getByRole('alert')).toContainText('No pudimos cargar tus métodos de pago')
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Métodos de pago' })).toBeVisible()
})
