import { expect, test, type Page } from '@playwright/test'

const user = {
  user_id: 'marketplace-company-user',
  email: 'marketplace@example.test',
  nombres: 'Ana',
  apellidos: 'Empresa',
  telefono: '',
  pais: 'Ecuador',
  ciudad: 'Quito',
  role: 'EMPRESA',
  mfa_enabled: false,
  permissions: [],
  profile_state: 'EMPRESA_ACTIVA',
  active_company_id: 'marketplace-company',
  collaborator_id: null,
}

const company = {
  id: 'marketplace-company',
  ruc: '1792146739001',
  razon_social: 'Empresa Marketplace Cia Ltda',
  nombre_comercial: 'Empresa Marketplace',
  tipo_persona: 'JURIDICA',
  estructura_societaria: 'Compañía limitada',
  estructura_societaria_id: 'structure-1',
  actividad_economica_id: 'activity-1',
  estado: 'ACTIVA',
  is_active: true,
  regimen_tributario: 'GENERAL',
  actividad_economica_codigo: 'S9600',
  actividad_economica_nombre: 'Servicios',
  fecha_constitucion: '2020-01-15',
  numero_empleados: 5,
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

const specialty = {
  id: '75000000-0000-4000-8000-000000000001',
  codigo: 'TRIBUTARIO',
  nombre: 'Tributario',
  categoria: 'Tributación',
}

function professional(index: number) {
  return {
    id: `85000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    nombres: index === 1 ? 'María José' : `Profesional ${index}`,
    apellidos: index === 1 ? 'Vega' : 'Aprobado',
    area_especializacion: 'Tributación',
    profesion: 'Contadora',
    trabajo_actual: null,
    descripcion_profesional: 'Asesoría tributaria para empresas.',
    modalidad_atencion: 'VIRTUAL' as const,
    pais_atencion: 'Ecuador',
    ciudad_atencion: 'Quito',
    zona_horaria: 'America/Guayaquil',
    tarifa_referencial: 35 + index,
    anios_experiencia: 8,
    cv_visible: false,
    estado_disponibilidad: 'DISPONIBLE' as const,
    visible_marketplace: true as const,
    estado: 'ACTIVO' as const,
    especialidad_ids: [specialty.id],
    especialidad_principal_id: specialty.id,
    calificacion_promedio: 4.8,
    cantidad_resenas: 12,
    tiene_servicios_activos: true,
  }
}

function searchResponse(items: ReturnType<typeof professional>[], total: number, page: number) {
  return {
    items,
    featured: items.slice(0, 1),
    especialidades: [specialty],
    total,
    page,
    page_size: 6,
    total_pages: total === 0 ? 0 : Math.ceil(total / 6),
  }
}

function trackedRequest(state: string, released = false) {
  return {
    id: 'request-marketplace-1',
    estado: state,
    fecha_preferida: '2026-10-04',
    hora_preferida: '10:00:00',
    descripcion: 'Revisar cierre contable.',
    monto_cotizado: '67.25',
    moneda: 'USD',
    hold_expira_at: '2026-10-01T10:00:00Z',
    hold_vigente: false,
    conflicto_horario: false,
    created_at: '2026-10-01T09:00:00Z',
    fecha_respuesta: released ? '2026-10-01T09:20:00Z' : null,
    motivo_rechazo: state === 'RECHAZADA' ? 'No puedo atender el horario.' : null,
    contacto_liberado_at: released ? '2026-10-01T09:20:00Z' : null,
    profesional: {
      id: 'professional-1', nombres: 'María', apellidos: 'Vega', profesion: 'Contadora',
      area_especializacion: 'Tributaria', zona_horaria: 'America/Guayaquil',
    },
    servicio: { id: 'service-1', nombre: 'Asesoría contable' },
    pago: {
      id: 'payment-1', estado: state === 'RECHAZADA' ? 'REEMBOLSADO' : 'APROBADO',
      monto: '67.25', moneda: 'USD', proveedor: 'SAFE_MOCK', fecha_intento: '2026-10-01T09:05:00Z',
      fecha_confirmacion: '2026-10-01T09:06:00Z', comision_porcentaje: '0.00',
      comision: '0.00', neto_profesional: '67.25',
    },
    cita: released ? {
      id: 'appointment-1', fecha_inicio: '2026-10-04T15:00:00Z', fecha_fin: '2026-10-04T16:00:00Z',
      modalidad: 'VIRTUAL', estado: 'CONFIRMADA', enlace_reunion: 'https://meet.example.org/appointment-1',
      ubicacion: null,
    } : null,
    contacto_profesional: released
      ? { correo: 'profesional@example.test', telefono: '+593999111222' }
      : null,
  }
}

async function mockAuthenticatedPortal(page: Page) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ json: { user } })
    if (url.pathname === '/api/v1/security/csrf-token') return route.fulfill({ json: { csrf_token: 'csrf-marketplace' } })
    if (url.pathname === '/api/v1/companies' && request.method() === 'GET') {
      return route.fulfill({ json: [company] })
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND' } } })
  })
}

test('busca perfiles verificados con filtros server-side y paginación', async ({ page }) => {
  const searchUrls: URL[] = []
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })

  await mockAuthenticatedPortal(page)
  await page.route('**/api/v1/marketplace/professionals**', async (route) => {
    const url = new URL(route.request().url())
    searchUrls.push(url)
    if (url.searchParams.get('page') === '2') {
      return route.fulfill({ json: searchResponse([professional(7)], 7, 2) })
    }
    const filtered = url.searchParams.has('q')
    return route.fulfill({
      json: searchResponse(filtered ? [professional(1)] : Array.from({ length: 6 }, (_, i) => professional(i + 1)), 7, 1),
    })
  })

  await page.goto('/app/marketplace')
  await expect(page.getByRole('heading', { name: 'Marketplace de profesionales' })).toBeVisible()
  await expect(page.getByText('María José Vega', { exact: true }).first()).toBeVisible()
  await expect(page.getByLabel('Ir a la página 2')).toBeVisible()
  await page.getByLabel('Ir a la página 2').click()
  await expect(
    page.getByRole('region', { name: 'Profesionales disponibles' })
      .getByText('Profesional 7 Aprobado', { exact: true }),
  ).toBeVisible()
  await expect.poll(() => searchUrls.at(-1)?.searchParams.get('page')).toBe('2')

  await page.getByLabel('Buscar por nombre, especialidad o palabra clave').fill('María')
  await page.getByLabel('Especialidad', { exact: true }).selectOption(specialty.id)
  await page.getByLabel('Calificación mínima').selectOption('4.5')
  await page.getByLabel('Modalidad', { exact: true }).selectOption('VIRTUAL')
  await page.getByLabel('Tarifa máxima por hora').fill('40')
  await page.getByLabel('Ordenar por').selectOption('MENOR_PRECIO')
  await expect(page.getByText('María José Vega', { exact: true }).first()).toBeVisible()
  await expect.poll(() => searchUrls.at(-1)?.searchParams.get('q')).toBe('María')
  const finalQuery = searchUrls.at(-1)!.searchParams
  expect(finalQuery.get('especialidad_id')).toBe(specialty.id)
  expect(finalQuery.get('calificacion_minima')).toBe('4.5')
  expect(finalQuery.get('modalidad')).toBe('VIRTUAL')
  expect(finalQuery.get('tarifa_maxima')).toBe('40')
  expect(finalQuery.get('orden')).toBe('MENOR_PRECIO')
  expect(finalQuery.get('page')).toBe('1')
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('recupera un error de red y distingue catálogo vacío de una búsqueda sin resultados', async ({ page }) => {
  let attempts = 0
  const searchUrls: URL[] = []
  await mockAuthenticatedPortal(page)
  await page.route('**/api/v1/marketplace/professionals**', async (route) => {
    attempts += 1
    searchUrls.push(new URL(route.request().url()))
    if (attempts === 1) {
      return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
    }
    return route.fulfill({ json: searchResponse([], 0, 0) })
  })

  await page.goto('/app/marketplace')
  await expect(page.getByRole('alert', { name: 'marketplace-load-error' })).toBeVisible()
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByText('No hay profesionales disponibles por ahora.')).toBeVisible()
  expect(attempts).toBe(2)

  await page.getByLabel('Buscar por nombre, especialidad o palabra clave').fill('contadora')
  await expect(page.getByText('Ningún profesional coincide con tu búsqueda.')).toBeVisible()

  await page.getByLabel('Calificación mínima').selectOption('4.5')
  await expect.poll(() => searchUrls.at(-1)?.searchParams.get('calificacion_minima')).toBe('4.5')
  await expect(page.getByText('Ningún profesional coincide con tu búsqueda.')).toBeVisible()

  await page.getByRole('button', { name: 'Limpiar filtros', exact: true }).click()
  await expect(page.getByText('No hay profesionales disponibles por ahora.')).toBeVisible()
  await expect.poll(() => searchUrls.at(-1)?.searchParams.has('calificacion_minima')).toBe(false)
})

test('ignora una respuesta de búsqueda que llega después del filtro más reciente', async ({ page }) => {
  let releaseInitial!: () => void
  const initialResponse = new Promise<void>((resolve) => { releaseInitial = resolve })
  const ratingRequests: string[] = []
  await mockAuthenticatedPortal(page)
  await page.route('**/api/v1/marketplace/professionals**', async (route) => {
    const url = new URL(route.request().url())
    const rating = url.searchParams.get('calificacion_minima')
    if (rating === null) {
      await initialResponse
      return route.fulfill({ json: searchResponse([professional(7)], 1, 1) })
    }
    ratingRequests.push(rating)
    return route.fulfill({ json: searchResponse([professional(1)], 1, 1) })
  })

  const firstRequest = page.waitForRequest((request) =>
    request.url().includes('/api/v1/marketplace/professionals') &&
    !new URL(request.url()).searchParams.has('calificacion_minima'),
  )
  await page.goto('/app/marketplace')
  await firstRequest
  await page.getByLabel('Calificación mínima').selectOption('4.5')
  await expect(page.getByText('María José Vega', { exact: true }).first()).toBeVisible()
  expect(ratingRequests).toContain('4.5')

  releaseInitial()
  await expect(page.getByText('Profesional 7 Aprobado', { exact: true })).not.toBeVisible()
  await expect(page.getByText('María José Vega', { exact: true }).first()).toBeVisible()
})

test('abre una ficha pública por deep link y carga disponibilidad por servicio', async ({ page }) => {
  const professionalId = '85000000-0000-4000-8000-000000000099'
  const serviceId = '86000000-0000-4000-8000-000000000099'
  const requests: string[] = []
  const reservationAttempts: { body: unknown; idempotencyKey: string | undefined; csrf: string | undefined }[] = []
  const checkoutAttempts: { body: unknown; idempotencyKey: string | undefined; csrf: string | undefined }[] = []
  const mockOutcomes: string[] = []
  let paymentConfirmed = false
  let cvUrl = 'https://files.example/cv.pdf'
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) {
      consoleErrors.push(message.text())
    }
  })
  await mockAuthenticatedPortal(page)
  await page.route(`**/api/v1/marketplace/professionals/${professionalId}**`, async (route) => {
    const url = new URL(route.request().url())
    requests.push(`${url.pathname}${url.search}`)
    if (url.pathname.endsWith('/requests') && route.request().method() === 'POST') {
      const body = route.request().postDataJSON()
      reservationAttempts.push({
        body,
        idempotencyKey: route.request().headers()['idempotency-key'],
        csrf: route.request().headers()['x-csrf-token'],
      })
      return route.fulfill({ status: 201, json: {
        id: 'request-marketplace-1', servicio_id: serviceId, estado: 'PENDIENTE_PAGO',
        fecha_preferida: body.fecha_preferida, hora_preferida: body.hora_preferida,
        descripcion: body.descripcion, monto_cotizado: '45.00', moneda: 'USD',
        hold_expira_at: '2027-10-01T09:40:00Z', created_at: '2026-10-01T09:30:00Z',
      } })
    }
    if (url.pathname.endsWith('/reviews')) {
      return route.fulfill({ json: {
        items: [{ id: 'review-1', autor_empresa: 'Cliente seguro', calificacion: 5, comentario: 'Buen servicio', fecha: '2026-09-20' }],
        total: 1, page: 1, page_size: 6, total_pages: 1,
      } })
    }
    if (url.pathname.endsWith('/availability')) {
      return route.fulfill({ json: {
        zona_horaria: 'America/Guayaquil', fecha_desde: '2026-10-02', fecha_hasta: '2026-10-31',
        dias: [{ fecha: '2026-10-05', slots: [
          { hora_inicio: '09:00:00', hora_fin: '10:00:00', ocupado: false },
          { hora_inicio: '10:00:00', hora_fin: '11:00:00', ocupado: true },
        ] }],
      } })
    }
    return route.fulfill({ json: {
      profesional: {
        ...professional(99), cv_visible: true, cv_url: cvUrl,
        foto_perfil_url: null, numero_licencia: 'NO-EXPONER', entidad_emisora: 'PRIVADA',
        archivo_credencial_url: 'https://files.example/credential.pdf', correo: 'privado@example.test',
      },
      especialidades: [specialty],
      servicios: [{ id: serviceId, nombre: 'Asesoría inicial', descripcion: 'Consulta de 60 minutos',
        duracion_estimada_minutos: 60, tarifa_referencial: '45.00', moneda: 'USD', modalidad: 'VIRTUAL' }],
      horarios: [{ id: 'schedule-1', dia_semana: 1, hora_inicio: '09:00:00', hora_fin: '13:00:00', modalidad: 'VIRTUAL' }],
    } })
  })

  const paymentStatus = (sent: boolean) => ({
    solicitud_id: 'request-marketplace-1',
    solicitud_estado: sent ? 'ENVIADA' : 'PENDIENTE_PAGO',
    hold_expira_at: '2027-10-01T09:40:00Z',
    hold_vigente: true,
    simulacion_permitida: true,
    pago: {
      id: 'payment-marketplace-1', estado: sent ? 'APROBADO' : 'PENDIENTE',
      monto: '45.00', moneda: 'USD', comision_porcentaje: '0.00', comision: '0.00',
      neto_profesional: '45.00', proveedor: 'SAFE_MOCK', fecha_intento: '2026-10-01T09:30:00Z',
      fecha_confirmacion: sent ? '2026-10-01T09:31:00Z' : null, contacto_liberado_at: null,
    },
  })
  await page.route('**/api/v1/marketplace/requests/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/checkout-intents')) {
      checkoutAttempts.push({
        body: route.request().postDataJSON(),
        idempotencyKey: route.request().headers()['idempotency-key'],
        csrf: route.request().headers()['x-csrf-token'],
      })
      return route.fulfill({ status: 201, json: paymentStatus(false) })
    }
    if (url.pathname.endsWith('/payment-status')) {
      return route.fulfill({ status: 200, json: paymentStatus(paymentConfirmed) })
    }
    return route.continue()
  })
  await page.route('**/api/v1/me/mock-marketplace-payments/**/events', async (route) => {
    mockOutcomes.push(route.request().postDataJSON().type)
    paymentConfirmed = true
    return route.fulfill({ status: 200, json: paymentStatus(true) })
  })

  await page.goto(`/app/marketplace/${professionalId}`)
  await expect(page.getByRole('heading', { name: 'Profesional 99 Aprobado' })).toBeVisible()
  await expect(page.getByText('Asesoría inicial')).toBeVisible()
  await expect(page.getByText('Buen servicio')).toBeVisible()
  await expect(page.getByRole('link', { name: /cv\.pdf/ })).toBeVisible()
  await expect(page.getByText(/NO-EXPONER|PRIVADA|credential\.pdf|privado@example\.test/)).toHaveCount(0)
  cvUrl = 'applications/private-cv-object-key'
  await page.reload()
  await expect(page.getByText(/enlace no disponible en esta vista/i)).toBeVisible()
  await expect(page.getByRole('link', { name: /applications/i })).toHaveCount(0)
  cvUrl = 'https://files.example/cv.pdf'
  await page.reload()
  await expect(page.getByRole('link', { name: /cv\.pdf/ })).toBeVisible()
  await page.getByLabel('Calificación', { exact: true }).selectOption('5')
  await expect.poll(() => requests.some((request) => request.includes('/reviews?calificacion=5'))).toBe(true)

  await page.getByRole('button', { name: 'Solicitar contacto' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('button', { name: /lun/i })).toBeVisible()
  await page.getByRole('button', { name: /lun/i }).click()
  await expect(page.getByRole('button', { name: /^09:00/ })).toBeEnabled()
  await expect(page.getByRole('button', { name: /^10:00.*ocupado/ })).toBeDisabled()
  await expect.poll(() => requests.some((request) => request.includes('/availability?service_id='))).toBe(true)
  expect(requests.filter((request) => request.endsWith(`/professionals/${professionalId}`))).toHaveLength(3)
  expect(requests.filter((request) => request.includes('/availability?'))).toHaveLength(1)
  await page.getByRole('button', { name: /^09:00/ }).click()
  await page.getByRole('textbox', { name: /^Describe tu necesidad/ }).fill('Revisar obligaciones tributarias')
  await page.getByRole('button', { name: 'Revisar solicitud' }).click()
  await page.getByRole('button', { name: 'Enviar solicitud' }).click()
  await expect(page.getByRole('heading', { name: 'Confirma el pago de tu solicitud' })).toBeVisible()
  await expect(page.getByText('Modo de prueba: no se realiza ningún cobro real.')).toBeVisible()
  await page.getByRole('button', { name: 'Simular pago aprobado' }).click()
  await expect(page.getByRole('heading', { name: 'Solicitud enviada al profesional' })).toBeVisible()
  expect(reservationAttempts).toHaveLength(1)
  expect(reservationAttempts[0]).toEqual({
    body: {
      servicio_id: serviceId,
      fecha_preferida: '2026-10-05',
      hora_preferida: '09:00',
      descripcion: 'Revisar obligaciones tributarias',
    },
    idempotencyKey: expect.any(String),
    csrf: 'csrf-marketplace',
  })
  expect(reservationAttempts[0].idempotencyKey).toHaveLength(36)
  expect(checkoutAttempts).toEqual([{
    body: {}, idempotencyKey: expect.any(String), csrf: 'csrf-marketplace',
  }])
  expect(checkoutAttempts[0].idempotencyKey).toHaveLength(36)
  expect(mockOutcomes).toEqual(['payment.succeeded'])
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('recupera el slot después de un conflicto de reserva y permite reintentar', async ({ page }) => {
  const professionalId = '85000000-0000-4000-8000-000000000077'
  const serviceId = '86000000-0000-4000-8000-000000000077'
  let availabilityAttempts = 0
  const reservationKeys: string[] = []
  let paymentConfirmed = false
  let reservationAttempts = 0
  await mockAuthenticatedPortal(page)
  await page.route(`**/api/v1/marketplace/professionals/${professionalId}**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/reviews')) {
      return route.fulfill({ json: { items: [], total: 0, page: 0, page_size: 6, total_pages: 0 } })
    }
    if (url.pathname.endsWith('/availability')) {
      availabilityAttempts += 1
      const firstAvailable = availabilityAttempts === 1
      return route.fulfill({ json: {
        zona_horaria: 'America/Guayaquil', fecha_desde: '2026-10-02', fecha_hasta: '2026-10-31',
        dias: [{ fecha: '2026-10-05', slots: [
          { hora_inicio: '09:00:00', hora_fin: '10:00:00', ocupado: !firstAvailable },
          { hora_inicio: '10:00:00', hora_fin: '11:00:00', ocupado: firstAvailable },
        ] }],
      } })
    }
    if (url.pathname.endsWith('/requests') && route.request().method() === 'POST') {
      reservationAttempts += 1
      reservationKeys.push(route.request().headers()['idempotency-key'] ?? '')
      if (reservationAttempts === 1) {
        return route.fulfill({ status: 409, json: { error: {
          code: 'MARKETPLACE_SLOT_UNAVAILABLE', message: 'Ese horario dejó de estar disponible.',
        } } })
      }
      const body = route.request().postDataJSON()
      return route.fulfill({ status: 201, json: {
        id: 'request-marketplace-retry', servicio_id: serviceId, estado: 'PENDIENTE_PAGO',
        fecha_preferida: body.fecha_preferida, hora_preferida: body.hora_preferida,
        descripcion: body.descripcion, monto_cotizado: '45.00', moneda: 'USD',
        hold_expira_at: '2027-10-01T09:40:00Z', created_at: '2026-10-01T09:30:00Z',
      } })
    }
    return route.fulfill({ json: {
      profesional: { ...professional(77), id: professionalId, foto_perfil_url: null, cv_url: null },
      especialidades: [specialty],
      servicios: [{ id: serviceId, nombre: 'Asesoria inicial', descripcion: 'Consulta de 60 minutos',
        duracion_estimada_minutos: 60, tarifa_referencial: '45.00', moneda: 'USD', modalidad: 'VIRTUAL' }],
      horarios: [],
    } })
  })

  const paymentStatus = (sent: boolean) => ({
    solicitud_id: 'request-marketplace-retry',
    solicitud_estado: sent ? 'ENVIADA' : 'PENDIENTE_PAGO',
    hold_expira_at: '2027-10-01T09:40:00Z',
    hold_vigente: true,
    simulacion_permitida: true,
    pago: {
      id: 'payment-marketplace-retry', estado: sent ? 'APROBADO' : 'PENDIENTE',
      monto: '45.00', moneda: 'USD', comision_porcentaje: '0.00', comision: '0.00',
      neto_profesional: '45.00', proveedor: 'SAFE_MOCK', fecha_intento: '2026-10-01T09:30:00Z',
      fecha_confirmacion: sent ? '2026-10-01T09:31:00Z' : null, contacto_liberado_at: null,
    },
  })
  await page.route('**/api/v1/marketplace/requests/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/checkout-intents')) {
      return route.fulfill({ status: 201, json: paymentStatus(false) })
    }
    if (url.pathname.endsWith('/payment-status')) {
      return route.fulfill({ status: 200, json: paymentStatus(paymentConfirmed) })
    }
    return route.continue()
  })
  await page.route('**/api/v1/me/mock-marketplace-payments/**/events', async (route) => {
    paymentConfirmed = true
    return route.fulfill({ status: 200, json: paymentStatus(true) })
  })

  await page.goto(`/app/marketplace/${professionalId}`)
  await page.getByRole('button', { name: 'Solicitar contacto' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: /lun/i }).click()
  await page.getByRole('button', { name: /^09:00/ }).click()
  await page.getByRole('textbox', { name: /^Describe tu necesidad/ }).fill('Consulta de obligaciones')
  await page.getByRole('button', { name: 'Revisar solicitud' }).click()
  await page.getByRole('button', { name: 'Enviar solicitud' }).click()
  await expect(page.getByRole('alert').getByText(/acaba de ocuparse/)).toBeVisible()
  await expect.poll(() => availabilityAttempts).toBe(2)
  await page.getByRole('button', { name: /^10:00/ }).click()
  await page.getByRole('button', { name: 'Revisar solicitud' }).click()
  await page.getByRole('button', { name: 'Enviar solicitud' }).click()
  await expect(page.getByRole('heading', { name: 'Confirma el pago de tu solicitud' })).toBeVisible()
  await page.getByRole('button', { name: 'Simular pago aprobado' }).click()
  await expect(page.getByRole('heading', { name: 'Solicitud enviada al profesional' })).toBeVisible()

  expect(reservationAttempts).toBe(2)
  expect(reservationKeys[0]).not.toBe(reservationKeys[1])
  expect(availabilityAttempts).toBe(2)
})
test('recupera errores del perfil y la disponibilidad sin recargar la página', async ({ page }) => {
  const professionalId = '85000000-0000-4000-8000-000000000088'
  let profileAttempts = 0
  let availabilityAttempts = 0
  await mockAuthenticatedPortal(page)
  await page.route(`**/api/v1/marketplace/professionals/${professionalId}**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/reviews')) {
      return route.fulfill({ json: { items: [], total: 0, page: 0, page_size: 6, total_pages: 0 } })
    }
    if (url.pathname.endsWith('/availability')) {
      availabilityAttempts += 1
      if (availabilityAttempts === 1) return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
      return route.fulfill({ json: { zona_horaria: 'America/Guayaquil', fecha_desde: '2026-10-02', fecha_hasta: '2026-10-31', dias: [] } })
    }
    profileAttempts += 1
    if (profileAttempts === 1) return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
    return route.fulfill({ json: {
      profesional: { ...professional(88), id: professionalId }, especialidades: [specialty],
      servicios: [{ id: '86000000-0000-4000-8000-000000000088', nombre: 'Consulta', descripcion: null,
        duracion_estimada_minutos: 45, tarifa_referencial: '35.00', moneda: 'USD', modalidad: 'VIRTUAL' }],
      horarios: [],
    } })
  })

  await page.goto(`/app/marketplace/${professionalId}`)
  await expect(page.getByRole('heading', { name: 'No pudimos cargar el perfil' })).toBeVisible()
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('heading', { name: 'Profesional 88 Aprobado' })).toBeVisible()
  await page.getByRole('button', { name: 'Solicitar contacto' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByRole('alert').getByText(/No pudimos consultar los horarios/)).toBeVisible()
  await page.getByRole('button', { name: 'Reintentar horarios' }).click()
  await expect(page.getByText(/No encontramos fechas con horarios seleccionables/)).toBeVisible()
  expect(profileAttempts).toBe(2)
  expect(availabilityAttempts).toBe(2)
})

test('rechaza el pago sin enviar la solicitud y permite un nuevo intento', async ({ page }) => {
  const professionalId = '85000000-0000-4000-8000-000000000066'
  const serviceId = '86000000-0000-4000-8000-000000000066'
  let paymentAttempt = 0
  let paymentState: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' = 'PENDIENTE'
  let requestSent = false
  const idempotencyKeys: string[] = []
  const outcomes: string[] = []
  await mockAuthenticatedPortal(page)
  await page.route(`**/api/v1/marketplace/professionals/${professionalId}**`, async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/reviews')) {
      return route.fulfill({ json: { items: [], total: 0, page: 0, page_size: 6, total_pages: 0 } })
    }
    if (url.pathname.endsWith('/availability')) {
      return route.fulfill({ json: {
        zona_horaria: 'America/Guayaquil', fecha_desde: '2026-10-02', fecha_hasta: '2026-10-31',
        dias: [{ fecha: '2026-10-05', slots: [
          { hora_inicio: '09:00:00', hora_fin: '10:00:00', ocupado: false },
        ] }],
      } })
    }
    if (url.pathname.endsWith('/requests') && route.request().method() === 'POST') {
      const body = route.request().postDataJSON()
      return route.fulfill({ status: 201, json: {
        id: 'request-marketplace-retry-payment', servicio_id: serviceId, estado: 'PENDIENTE_PAGO',
        fecha_preferida: body.fecha_preferida, hora_preferida: body.hora_preferida,
        descripcion: body.descripcion, monto_cotizado: '45.00', moneda: 'USD',
        hold_expira_at: '2027-10-01T09:40:00Z', created_at: '2026-10-01T09:30:00Z',
      } })
    }
    return route.fulfill({ json: {
      profesional: { ...professional(66), id: professionalId, foto_perfil_url: null, cv_url: null },
      especialidades: [specialty],
      servicios: [{ id: serviceId, nombre: 'Consulta inicial', descripcion: null,
        duracion_estimada_minutos: 60, tarifa_referencial: '45.00', moneda: 'USD', modalidad: 'VIRTUAL' }],
      horarios: [],
    } })
  })
  const paymentStatus = () => ({
    solicitud_id: 'request-marketplace-retry-payment',
    solicitud_estado: requestSent ? 'ENVIADA' : 'PENDIENTE_PAGO',
    hold_expira_at: '2027-10-01T09:40:00Z',
    hold_vigente: true,
    simulacion_permitida: true,
    pago: {
      id: `payment-marketplace-${paymentAttempt}`, estado: paymentState,
      monto: '45.00', moneda: 'USD', comision_porcentaje: '0.00', comision: '0.00',
      neto_profesional: '45.00', proveedor: 'SAFE_MOCK', fecha_intento: '2026-10-01T09:30:00Z',
      fecha_confirmacion: paymentState === 'PENDIENTE' ? null : '2026-10-01T09:31:00Z',
      contacto_liberado_at: null,
    },
  })
  await page.route('**/api/v1/marketplace/requests/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/checkout-intents')) {
      paymentAttempt += 1
      paymentState = 'PENDIENTE'
      idempotencyKeys.push(route.request().headers()['idempotency-key'] ?? '')
      return route.fulfill({ status: 201, json: paymentStatus() })
    }
    if (url.pathname.endsWith('/payment-status')) {
      return route.fulfill({ status: 200, json: paymentStatus() })
    }
    return route.continue()
  })
  await page.route('**/api/v1/me/mock-marketplace-payments/**/events', async (route) => {
    const type = route.request().postDataJSON().type as string
    outcomes.push(type)
    if (type === 'payment.failed') paymentState = 'RECHAZADO'
    else {
      paymentState = 'APROBADO'
      requestSent = true
    }
    return route.fulfill({ status: 200, json: paymentStatus() })
  })

  await page.goto(`/app/marketplace/${professionalId}`)
  await page.getByRole('button', { name: 'Solicitar contacto' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: /lun/i }).click()
  await page.getByRole('button', { name: /^09:00/ }).click()
  await page.getByRole('textbox', { name: /^Describe tu necesidad/ }).fill('Consulta de obligaciones')
  await page.getByRole('button', { name: 'Revisar solicitud' }).click()
  await page.getByRole('button', { name: 'Enviar solicitud' }).click()
  // Los tres botones del pago deben caber dentro del diálogo: antes desbordaban por
  // la izquierda y quedaban recortados (CI-3 lo detectó con las fuentes de Linux).
  const dialogo = page.getByRole('dialog')
  const botonesPago = ['Cerrar por ahora', 'Simular pago rechazado', 'Simular pago aprobado']
  await expect(dialogo.getByRole('button', { name: botonesPago[2] })).toBeVisible()
  const cajaDialogo = (await dialogo.boundingBox())!
  for (const nombre of botonesPago) {
    const caja = (await dialogo.getByRole('button', { name: nombre }).boundingBox())!
    expect(caja.x, nombre).toBeGreaterThanOrEqual(cajaDialogo.x)
    expect(caja.x + caja.width, nombre).toBeLessThanOrEqual(cajaDialogo.x + cajaDialogo.width)
  }
  await page.getByRole('button', { name: 'Simular pago rechazado' }).click()
  await expect(page.getByText('PAGO RECHAZADO')).toBeVisible()
  await expect(page.getByRole('alert').getByText(/La solicitud no se envió/)).toBeVisible()
  await page.getByRole('button', { name: 'Reintentar pago' }).click()
  await expect.poll(() => paymentAttempt).toBe(2)
  await page.getByRole('button', { name: 'Simular pago aprobado' }).click()
  await expect(page.getByRole('heading', { name: 'Solicitud enviada al profesional' })).toBeVisible()

  expect(idempotencyKeys).toHaveLength(2)
  expect(idempotencyKeys[0]).not.toBe(idempotencyKeys[1])
  expect(outcomes).toEqual(['payment.failed', 'payment.succeeded'])
})

test('filtra solicitudes rechazadas, muestra reembolso y protege contacto en el detalle', async ({ page }) => {
  const filteredStates: string[] = []
  await mockAuthenticatedPortal(page)
  await page.route('**/api/v1/marketplace/requests**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/request-marketplace-1')) {
      return route.fulfill({ json: trackedRequest('RECHAZADA') })
    }
    const state = url.searchParams.get('estado') ?? ''
    filteredStates.push(state)
    const item = trackedRequest(state === 'RECHAZADA' ? 'RECHAZADA' : 'ENVIADA')
    return route.fulfill({ json: { items: [item], total: 1, page: 1, page_size: 10, total_pages: 1 } })
  })

  await page.goto('/app/marketplace/solicitudes')
  await expect(page.getByRole('heading', { name: 'Mis solicitudes' })).toBeVisible()
  await expect(page.getByText('1 solicitud', { exact: true })).toBeVisible()
  await page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: 'Rechazada' }).click()
  await page.getByRole('link', { name: 'Ver seguimiento' }).click()
  await expect(page).toHaveURL(/\/app\/marketplace\/solicitudes\/request-marketplace-1$/)
  // La ruta de detalle se carga en diferido: esperar su encabezado antes de leer
  // el estado, porque la lista sigue montada mientras llega el chunk.
  await expect(page.getByRole('heading', { name: 'Seguimiento de solicitud' })).toBeVisible()
  await expect(page.getByRole('main').getByText('Rechazada', { exact: true })).toBeVisible()
  await expect(page.getByText('No puedo atender el horario.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Estado del pago' })).toBeVisible()
  await expect(page.getByText('REEMBOLSADO')).toBeVisible()
  await expect(page.getByText('El contacto se habilitará cuando el profesional acepte y se confirme la cita.')).toBeVisible()
  await expect(page.getByText('profesional@example.test')).toHaveCount(0)
  expect(filteredStates).toContain('RECHAZADA')
})

test('el deep link revela cita y contacto solo en estado liberado', async ({ page }) => {
  await mockAuthenticatedPortal(page)
  await page.route('**/api/v1/marketplace/requests/**', (route) =>
    route.fulfill({ json: trackedRequest('CONTACTO_LIBERADO', true) }),
  )

  await page.goto('/app/marketplace/solicitudes/request-marketplace-1')
  await expect(page.getByRole('heading', { name: 'Seguimiento de solicitud' })).toBeVisible()
  await expect(page.getByText('Contacto liberado')).toBeVisible()
  await expect(page.getByText('profesional@example.test')).toBeVisible()
  await expect(page.getByText('+593999111222')).toBeVisible()
  await expect(page.getByText(/Confirmada · Virtual/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Abrir enlace de reunión' })).toHaveAttribute(
    'href',
    'https://meet.example.org/appointment-1',
  )
})

test('avisa a la empresa de un turno en conflicto y evita repetir el pago', async ({ page }) => {
  await mockAuthenticatedPortal(page)
  await page.route('**/api/v1/marketplace/requests/request-marketplace-1', (route) =>
    route.fulfill({ json: { ...trackedRequest('ENVIADA'), conflicto_horario: true } }),
  )

  await page.goto('/app/marketplace/solicitudes/request-marketplace-1')
  await expect(page.getByRole('heading', { name: 'Seguimiento de solicitud' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText(/no vuelvas a pagar/i)
  await expect(page.getByRole('button', { name: 'Actualizar estado' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Buscar otro horario' })).toHaveAttribute(
    'href', '/app/marketplace',
  )
  await expect(page.getByRole('button', { name: /Continuar pago|Reintentar pago/ })).toHaveCount(0)
})

test('confirma a la empresa que un pago tardío fue devuelto y el turno se liberó', async ({ page }) => {
  await mockAuthenticatedPortal(page)
  const request = trackedRequest('PENDIENTE_PAGO')
  await page.route('**/api/v1/marketplace/requests/request-marketplace-1', (route) =>
    route.fulfill({
      json: {
        ...request,
        pago: { ...request.pago, estado: 'REEMBOLSADO' },
      },
    }),
  )

  await page.goto('/app/marketplace/solicitudes/request-marketplace-1')

  await expect(page.getByText(/la devolución quedó registrada/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Continuar pago|Reintentar pago/ })).toHaveCount(0)
})

test('publica una reseña solo después de completar la cita y permite reintentar', async ({ page }) => {
  let attempts = 0
  let submitted: unknown
  await mockAuthenticatedPortal(page)
  await page.route('**/api/v1/marketplace/requests/request-marketplace-1', (route) =>
    route.fulfill({ json: { ...trackedRequest('FINALIZADA', true), resena: null, cita: {
      id: 'appointment-1', fecha_inicio: '2026-10-04T15:00:00Z', fecha_fin: '2026-10-04T16:00:00Z',
      modalidad: 'VIRTUAL', estado: 'COMPLETADA', enlace_reunion: null, ubicacion: null,
    } } }),
  )
  await page.route('**/api/v1/marketplace/requests/request-marketplace-1/reviews', async (route) => {
    attempts += 1
    submitted = route.request().postDataJSON()
    if (attempts === 1) return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
    return route.fulfill({ status: 201, json: {
      id: 'review-1', calificacion: 4, comentario: 'Atención clara', estado: 'PUBLICADA', created_at: '2026-10-04T16:00:00Z',
    } })
  })

  await page.goto('/app/marketplace/solicitudes/request-marketplace-1')
  await expect(page.getByRole('heading', { name: 'Reseña del servicio' })).toBeVisible()
  await page.getByLabel('Calificación').selectOption('4')
  await page.getByLabel('Comentario (opcional)').fill('Atención clara')
  await page.getByRole('button', { name: 'Publicar reseña' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Publicar reseña' }).click()
  await expect(page.getByRole('status')).toContainText('4/5 · Publicada')
  await expect(page.getByText('Atención clara')).toBeVisible()
  expect(submitted).toEqual({ calificacion: 4, comentario: 'Atención clara' })
  expect(attempts).toBe(2)
})

test('recupera un error temporal al cargar solicitudes de la empresa', async ({ page }) => {
  let attempts = 0
  await mockAuthenticatedPortal(page)
  await page.route('**/api/v1/marketplace/requests**', (route) => {
    attempts += 1
    if (attempts === 1) {
      return route.fulfill({ status: 503, json: { error: { code: 'DATABASE_UNAVAILABLE' } } })
    }
    return route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 10, total_pages: 0 } })
  })

  await page.goto('/app/marketplace/solicitudes')
  await expect(page.getByRole('alert')).toContainText(
    'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.',
  )
  await page.getByRole('button', { name: /Reintentar/ }).click()
  await expect(page.getByText('Todavía no tienes solicitudes de servicios.')).toBeVisible()
  expect(attempts).toBe(2)
})

test('retira contacto del detalle al cambiar la empresa activa', async ({ page }) => {
  const secondCompany = {
    ...company,
    id: 'marketplace-company-2',
    ruc: '1792146739002',
    nombre_comercial: 'Segunda empresa',
    razon_social: 'Segunda empresa Cia Ltda',
    is_active: false,
  }
  let activeCompanyId = company.id
  let activationCalls = 0
  const requestCompanyIds: string[] = []
  await mockAuthenticatedPortal(page)
  await page.route('**/api/v1/companies', (route) => route.fulfill({
    json: [
      { ...company, is_active: activeCompanyId === company.id },
      { ...secondCompany, is_active: activeCompanyId === secondCompany.id },
    ],
  }))
  await page.route('**/api/v1/companies/*/activate', async (route) => {
    activationCalls += 1
    activeCompanyId = new URL(route.request().url()).pathname.split('/').at(-2) ?? ''
    return route.fulfill({ json: { active_company_id: activeCompanyId } })
  })
  await page.route('**/api/v1/marketplace/requests/**', async (route) => {
    requestCompanyIds.push(activeCompanyId)
    if (activeCompanyId !== company.id) {
      return route.fulfill({ status: 404, json: { error: { code: 'MARKETPLACE_REQUEST_NOT_FOUND' } } })
    }
    return route.fulfill({ json: trackedRequest('CONTACTO_LIBERADO', true) })
  })

  await page.goto('/app/marketplace/solicitudes/request-marketplace-1')
  await expect(page.getByText('profesional@example.test')).toBeVisible()
  await page.getByRole('button', { name: /Empresa Marketplace/ }).click()
  await page.getByRole('menuitem', { name: /Segunda empresa/ }).click()
  await expect(page.getByRole('button', { name: /Segunda empresa/ })).toBeVisible()
  await expect(page.getByText('profesional@example.test')).toHaveCount(0)

  expect(activationCalls).toBe(1)
  expect(requestCompanyIds).toContain(secondCompany.id)
})
