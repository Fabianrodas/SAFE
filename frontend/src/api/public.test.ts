import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient, setTabCompanyId } from './client'
import {
  getCurrentLegalDocuments,
  getMarketplaceProfessionals,
  getMarketplaceProfessionalProfile,
  getMarketplaceProfessionalReviews,
  getMarketplaceAvailability,
  createMarketplaceReservation,
  createMarketplaceCheckoutIntent,
  createMarketplaceCompanyReview,
  getMarketplacePaymentStatus,
  getMarketplaceRequests,
  getMarketplaceRequest,
  simulateMarketplacePaymentEvent,
  getPublicPlans,
  getMySubscription,
  scheduleSubscriptionPlan,
  getPaymentMethods,
  createCheckoutIntent,
  getMyPayments,
  getMyTutorials,
  getMyCollaboratorTutorials,
  getMyFinancialInputSchema,
  getCompanyFinancialDraft,
  getMyFinancialRecords,
  getCompanyFinancialRecord,
  getCompanyFinancialIndicators,
  getCompanyFinancialRecordComparison,
  getCompanyFinancialIndicatorHistory,
  getCompanyDashboard,
  getCompanyDiagnostic,
  getCompanyObligations,
  getCompanyObligation,
  generateCompanyObligations,
  completeCompanyObligation,
  confirmCompanyFinancialRecord,
  saveCompanyFinancialDraft,
  createPaymentMethod,
  cancelScheduledSubscriptionPlan,
  getCompanyDemoMarker,
  getCompanyOnboardingCatalogs,
  getOwnedCompanies,
  activateOwnedCompany,
  getCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  registerCompany,
  getAccountPreferences,
  updateAccount,
  updateAccountPreferences,
  changePassword,
  setupMfa,
  enableMfa,
  disableMfa,
  updateCompanyObligationReminder,
  getNotifications,
  markNotificationRead,
  getCollaboratorNotificationPreferences,
  updateCollaboratorNotificationPreference,
  getCollaboratorNotifications,
  markCollaboratorNotificationRead,
  updateOwnedCompany,
  validateCompanyRuc,
  verifyEmail,
  requestPasswordReset,
  resetPassword,
  getCompanyExport,
  getAccountExport,
  submitProfessionalApplication,
  activateCollaboratorAccount,
  getMyCollaboratorProfile,
  getMyCollaboratorDashboard,
  updateMyCollaboratorProfile,
  getMyCollaboratorServices,
  createMyCollaboratorService,
  updateMyCollaboratorService,
  getMyCollaboratorRequests,
  getMyCollaboratorRequest,
  acceptMyCollaboratorRequest,
  rejectMyCollaboratorRequest,
  getAdminManagedUsers,
  getAdminManagedCompanies,
  getAdminManagedCollaborators,
  getAdminApplications,
  getAdminApplication,
  reviewAdminApplication,
  resendAdminApplicationActivation,
  updateAdminManagedUserState,
  getAdminPlans,
  getAdminDashboardMetrics,
  getAdminRolePermissions,
  getAdminNormativeCatalog,
  createAdminNormativeRecord,
  updateAdminNormativeRecord,
  submitAdminNormativeRuleReview,
  reviewAdminNormativeRule,
  publishAdminNormativeRule,
  getAdminFinancialCatalog,
  createAdminFinancialRecord,
  updateAdminFinancialRecord,
  getAdminMasterCatalog,
  createAdminMasterCatalogRecord,
  updateAdminMasterCatalogRecord,
  getAdminSimulationCatalog,
  createAdminSimulationRecord,
  updateAdminSimulationRecord,
  createAdminPlan,
  updateAdminPlan,
  deleteAdminPlan,
  getAdminAuthorization,
  stepUpAdminAuthorization,
  getAdminTutorialCatalog,
  getAdminOperationsAudit,
  getAdminSecurityAlerts,
  resolveAdminIncident,
  createAdminTutorial,
  updateAdminTutorial,
  deleteAdminTutorial,
  type AdminTutorialWrite,
} from './public'

afterEach(() => vi.unstubAllGlobals())

function requestAt(fetchMock: ReturnType<typeof vi.fn>, index: number): Request {
  const request = fetchMock.mock.calls[index]?.[0]
  expect(request).toBeInstanceOf(Request)
  return request as Request
}

describe('company dashboard OpenAPI facade', () => {
  afterEach(() => vi.restoreAllMocks())

  it('loads dashboard and diagnostic through generated paths with encoded company IDs', async () => {
    const dashboard = {
      company_id: 'company / one',
      financial: { has_data: false, latest_period: null, trend: [] },
      kpis: { monthly_income: null, income_change_percent: null, working_capital: null, next_obligation: null },
      indicators: [],
      obligations: { outstanding_count: 0, upcoming_count: 0, items: [] },
    }
    const diagnostic = {
      company_id: 'company / one', status: 'NO_FINANCIAL_DATA', financial_record: null,
      score: null, coverage: { available_indicators: 0, total_indicators: 0, percentage: null },
      strengths: [], risks: [], recommendations: [], professional_review_required: null,
      professional_review_status: 'NOT_CONFIGURED', evidence: [], disclaimer: 'Informativo.',
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(dashboard), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(diagnostic), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCompanyDashboard('company / one')).resolves.toEqual(dashboard)
    await expect(getCompanyDiagnostic('company / one')).resolves.toEqual(diagnostic)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(new URL((fetchMock.mock.calls[0]?.[0] as Request).url).pathname)
      .toBe('/api/v1/companies/company%20%2F%20one/dashboard')
    expect(new URL((fetchMock.mock.calls[1]?.[0] as Request).url).pathname)
      .toBe('/api/v1/companies/company%20%2F%20one/diagnostic')
  })

  it('preserves normalized API error message, code, and status for both endpoints', async () => {
    const response = new Response(null, { status: 503 })
    const getSpy = vi.spyOn(apiClient, 'GET')
      .mockResolvedValue({
        error: { error: { code: 'DATABASE_UNAVAILABLE', message: 'Intenta más tarde.' } },
        response,
      } as never)

    await expect(getCompanyDashboard('company-1')).rejects.toMatchObject({
      name: 'ApiRequestError', message: 'Intenta más tarde.', code: 'DATABASE_UNAVAILABLE', status: 503,
    })
    await expect(getCompanyDiagnostic('company-1')).rejects.toMatchObject({
      name: 'ApiRequestError', message: 'Intenta más tarde.', code: 'DATABASE_UNAVAILABLE', status: 503,
    })
    expect(getSpy).toHaveBeenCalledTimes(2)
  })

  it('maps an empty non-OK response to a request error with its HTTP status', async () => {
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: undefined,
      response: new Response(null, { status: 503 }),
    } as never)

    await expect(getCompanyDiagnostic('company-1')).rejects.toMatchObject({
      name: 'ApiRequestError',
      message: 'No pudimos completar la solicitud. Revisa los datos e intenta nuevamente.',
      code: 'REQUEST_FAILED',
      status: 503,
    })
  })

  it('shares a pending dashboard request and clears it after settlement', async () => {
    let resolveRequest!: (value: unknown) => void
    const getSpy = vi.spyOn(apiClient, 'GET')
      .mockReturnValueOnce(new Promise((resolve) => { resolveRequest = resolve }) as never)
      .mockResolvedValueOnce({
        data: {
          company_id: 'company-dedupe', financial: { has_data: false, latest_period: null, trend: [] },
          kpis: { monthly_income: null, income_change_percent: null, working_capital: null, next_obligation: null },
          indicators: [], obligations: { outstanding_count: 0, upcoming_count: 0, items: [] },
        },
        response: new Response(),
      } as never)
    const first = getCompanyDashboard('company-dedupe')
    const second = getCompanyDashboard('company-dedupe')

    expect(second).toBe(first)
    expect(getSpy).toHaveBeenCalledTimes(1)

    const dashboard = {
      company_id: 'company-dedupe', financial: { has_data: false, latest_period: null, trend: [] },
      kpis: { monthly_income: null, income_change_percent: null, working_capital: null, next_obligation: null },
      indicators: [], obligations: { outstanding_count: 0, upcoming_count: 0, items: [] },
    }
    resolveRequest({ data: dashboard, response: new Response() })
    await expect(first).resolves.toEqual(dashboard)
    await getCompanyDashboard('company-dedupe')
    expect(getSpy).toHaveBeenCalledTimes(2)
  })
})

describe('company obligations OpenAPI facade', () => {
  afterEach(() => vi.restoreAllMocks())

  it('routes read and mutations through the generated obligation operations', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: {}, response: new Response() } as never)
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({ data: {}, response: new Response() } as never)
    const patchSpy = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({ data: {}, response: new Response() } as never)

    await getCompanyObligations('company-1', '2026-10-01', '2027-09-30', '2026-10-26')
    await getCompanyObligation('company-1', 'obligation-1', '2026-10-26')
    await generateCompanyObligations('company-1', '2026-10-01', '2027-09-01')
    await completeCompanyObligation('company-1', 'obligation-1', 'Presentada')
    await updateCompanyObligationReminder('company-1', 'obligation-2', true)

    expect(getSpy).toHaveBeenCalledWith('/api/v1/companies/{company_id}/obligations', {
      params: {
        path: { company_id: 'company-1' },
        query: { fecha_limite_desde: '2026-10-01', fecha_limite_hasta: '2027-09-30', as_of: '2026-10-26' },
      },
    })
    expect(getSpy).toHaveBeenCalledWith('/api/v1/companies/{company_id}/obligations/{obligation_id}', {
      params: {
        path: { company_id: 'company-1', obligation_id: 'obligation-1' },
        query: { as_of: '2026-10-26' },
      },
    })
    expect(postSpy).toHaveBeenCalledWith('/api/v1/companies/{company_id}/obligations/generate', {
      params: { path: { company_id: 'company-1' } },
      body: { periodo_desde: '2026-10-01', periodo_hasta: '2027-09-01' },
    })
    expect(patchSpy).toHaveBeenNthCalledWith(1, '/api/v1/companies/{company_id}/obligations/{obligation_id}/complete', {
      params: { path: { company_id: 'company-1', obligation_id: 'obligation-1' } },
      body: { notas: 'Presentada' },
    })
    expect(patchSpy).toHaveBeenNthCalledWith(2, '/api/v1/companies/{company_id}/obligations/{obligation_id}/reminder', {
      params: { path: { company_id: 'company-1', obligation_id: 'obligation-2' } },
      body: { activo: true, dias_anticipacion: 7 },
    })
  })

  it('preserves normalized API errors for obligation mutations', async () => {
    const patchSpy = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({
      error: { error: { code: 'OBLIGATION_NOT_FOUND', message: 'No encontramos la obligación.' } },
      response: new Response(null, { status: 404 }),
    } as never)

    await expect(completeCompanyObligation('company-1', 'missing-obligation'))
      .rejects.toMatchObject({
        name: 'ApiRequestError', code: 'OBLIGATION_NOT_FOUND', status: 404,
        message: 'No encontramos la obligación.',
      })
    expect(patchSpy).toHaveBeenCalledTimes(1)
  })
})

describe('admin user management API', () => {
  it('loads a bounded user page using server-side filters', async () => {
    const result = { items: [], total: 0, page: 2, page_size: 20, total_pages: 0 }
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: result,
      response: new Response(JSON.stringify(result), { status: 200 }),
    } as never)

    await expect(getAdminManagedUsers({ page: 2, pageSize: 20, q: 'Ada', state: 'ACTIVO' }))
      .resolves.toEqual(result)

    expect(getSpy).toHaveBeenCalledWith('/api/v1/admin/management/users', {
      params: { query: { page: 2, page_size: 20, q: 'Ada', estado: 'ACTIVO', sin_empresa: undefined } },
    })
  })

  it('maps company and collaborator filters to the API contract', async () => {
    const result = { items: [], total: 0, page: 1, page_size: 10, total_pages: 0 }
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: result,
      response: new Response(JSON.stringify(result), { status: 200 }),
    } as never)

    await getAdminManagedCompanies({ q: 'Acme', state: 'ACTIVA' })
    await getAdminManagedCollaborators({ accountState: 'SUSPENDIDO', profileState: 'ACTIVO' })

    expect(getSpy).toHaveBeenNthCalledWith(1, '/api/v1/admin/management/companies', {
      params: { query: { page: 1, page_size: 10, q: 'Acme', estado: 'ACTIVA' } },
    })
    expect(getSpy).toHaveBeenNthCalledWith(2, '/api/v1/admin/management/collaborators', {
      params: {
        query: {
          page: 1, page_size: 10, q: undefined,
          estado_cuenta: 'SUSPENDIDO', estado_perfil: 'ACTIVO',
        },
      },
    })
  })

  it('loads bounded recent company and application pages using the generated query names', async () => {
    const result = { items: [], total: 0, page: 1, page_size: 4, total_pages: 0 }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(result), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(result), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminManagedCompanies({ page: 1, pageSize: 4 })).resolves.toEqual(result)
    await expect(getAdminApplications({ page: 1, pageSize: 4, order: 'recientes' })).resolves.toEqual(result)

    const companyRequest = fetchMock.mock.calls[0]?.[0] as Request
    const applicationsRequest = fetchMock.mock.calls[1]?.[0] as Request
    expect(new URL(companyRequest.url).pathname + new URL(companyRequest.url).search)
      .toBe('/api/v1/admin/management/companies?page=1&page_size=4')
    expect(new URL(applicationsRequest.url).pathname + new URL(applicationsRequest.url).search)
      .toBe('/api/v1/admin/applications?page=1&page_size=4&orden=recientes')
    expect(companyRequest.credentials).toBe('include')
    expect(applicationsRequest.credentials).toBe('include')
  })

  it('normalizes typed admin list errors with status and API code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'ADMIN_REQUIRED', message: 'Se requiere acceso de administrador.' },
    }), { status: 403 })))

    await expect(getAdminApplications({ order: 'recientes' })).rejects.toMatchObject({
      name: 'ApiRequestError',
      code: 'ADMIN_REQUIRED',
      status: 403,
      message: 'Se requiere acceso de administrador.',
    })
  })

  it('performs step-up and sends a CSRF protected state change', async () => {
    const authorization = { permissions: ['ADMIN_ACCESS'], step_up_valid_until: null }
    const updated = { id: 'user-1', estado: 'SUSPENDIDO' }
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: authorization,
      response: new Response(JSON.stringify(authorization), { status: 200 }),
    } as never)
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: authorization,
      response: new Response(JSON.stringify(authorization), { status: 200 }),
    } as never)
    const patchSpy = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({
      data: updated,
      response: new Response(JSON.stringify(updated), { status: 200 }),
    } as never)

    await expect(stepUpAdminAuthorization('123456')).resolves.toEqual(authorization)
    await expect(getAdminAuthorization()).resolves.toEqual(authorization)
    await expect(updateAdminManagedUserState('user-1', 'SUSPENDIDO')).resolves.toEqual(updated)

    expect(postSpy).toHaveBeenCalledWith('/api/v1/admin/step-up', {
      body: { code: '123456' },
    })
    expect(getSpy).toHaveBeenCalledWith('/api/v1/admin/me/authorization')
    expect(patchSpy).toHaveBeenCalledWith('/api/v1/admin/management/users/{user_id}/state', {
      params: { path: { user_id: 'user-1' } },
      body: { estado: 'SUSPENDIDO' },
    })
  })

  it('loads application projections and submits evidence through generated admin operations', async () => {
    const page = { items: [], total: 0, page: 2, page_size: 20, total_pages: 0 }
    const detail = { id: 'application-1', archivos: [] }
    const reviewed = {
      id: 'application-1', estado: 'APROBADA', reviewed_at: '2026-10-02T12:00:00Z',
      activation_delivery: 'LOCAL_SINK', decision_notice_delivery: 'NOT_APPLICABLE',
    }
    const resent = { id: 'application-1', activation_delivery: 'LOCAL_SINK' }
    const getSpy = vi.spyOn(apiClient, 'GET')
      .mockResolvedValueOnce({ data: page, response: new Response(JSON.stringify(page), { status: 200 }) } as never)
      .mockResolvedValueOnce({ data: detail, response: new Response(JSON.stringify(detail), { status: 200 }) } as never)
    const postSpy = vi.spyOn(apiClient, 'POST')
      .mockResolvedValueOnce({
        data: reviewed,
        response: new Response(JSON.stringify(reviewed), { status: 200 }),
      } as never)
      .mockResolvedValueOnce({
        data: resent,
        response: new Response(JSON.stringify(resent), { status: 200 }),
      } as never)

    await expect(getAdminApplications({ page: 2, pageSize: 20, q: ' Ada ', state: 'PENDIENTE' }))
      .resolves.toEqual(page)
    await expect(getAdminApplication('application-1')).resolves.toEqual(detail)
    await expect(reviewAdminApplication('application-1', {
      estado: 'APROBADA', evidencia_revision: 'Registro público consultado y coincidencia confirmada.',
    })).resolves.toEqual(reviewed)
    await expect(resendAdminApplicationActivation('application-1')).resolves.toEqual(resent)

    expect(getSpy).toHaveBeenNthCalledWith(1, '/api/v1/admin/applications', {
      params: { query: { page: 2, page_size: 20, q: 'Ada', estado: 'PENDIENTE', orden: undefined } },
    })
    expect(getSpy).toHaveBeenNthCalledWith(2, '/api/v1/admin/applications/{application_id}', {
      params: { path: { application_id: 'application-1' } },
    })
    expect(postSpy).toHaveBeenCalledWith('/api/v1/admin/applications/{application_id}/review', {
      params: { path: { application_id: 'application-1' } },
      body: {
        estado: 'APROBADA', evidencia_revision: 'Registro público consultado y coincidencia confirmada.',
      },
    })
    expect(postSpy).toHaveBeenCalledWith('/api/v1/admin/applications/{application_id}/activation/resend', {
      params: { path: { application_id: 'application-1' } },
    })
  })
})

describe('admin plans API', () => {
  const plan = {
    id: 'plan-1', codigo: 'ANALITICA', nombre: 'Plan Analitica', descripcion: '',
    precio_mensual: '39.00', moneda: 'USD', dias_prueba: 7, nivel_soporte: 'GENERAL',
    renovacion_automatica_default: true, orden_visualizacion: 4, activo: true,
    disponible_venta: true, updated_at: '2026-10-02T12:00:00Z', users: 0,
    suscripciones_protegidas: 0, pagos_pendientes: 0, modules: ['EMPRESAS'],
    limits: { EMPRESAS: 2, SIMULACIONES_MENSUALES: 8, CONTACTOS_MENSUALES: 3, INFORMES_MENSUALES: 4 },
  }
  const input = {
    codigo: 'ANALITICA', nombre: 'Plan Analitica', descripcion: '', precio_mensual: '39.00',
    moneda: 'USD', dias_prueba: 7, nivel_soporte: 'GENERAL',
    renovacion_automatica_default: true, orden_visualizacion: 4, activo: true,
    disponible_venta: true, modules: ['EMPRESAS'],
    limits: { EMPRESAS: 2, SIMULACIONES_MENSUALES: 8, CONTACTOS_MENSUALES: 3, INFORMES_MENSUALES: 4 },
  }

  it('loads the admin plan aggregate and database-backed role permissions', async () => {
    const plans = { items: [plan], modules: [{ codigo: 'EMPRESAS', nombre: 'Empresas', descripcion: null }] }
    const permissions = { roles: [{ codigo: 'EMPRESA', nombre: 'Empresa', permissions: ['EMPRESAS_READ'] }] }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(plans), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(permissions), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminPlans()).resolves.toEqual(plans)
    await expect(getAdminRolePermissions()).resolves.toEqual(permissions)
    const plansRequest = fetchMock.mock.calls[0]?.[0] as Request
    const permissionsRequest = fetchMock.mock.calls[1]?.[0] as Request
    expect(new URL(plansRequest.url).pathname).toBe('/api/v1/admin/plans')
    expect(plansRequest.method).toBe('GET')
    expect(plansRequest.credentials).toBe('include')
    expect(new URL(permissionsRequest.url).pathname).toBe('/api/v1/admin/roles/permissions')
    expect(permissionsRequest.method).toBe('GET')
    expect(permissionsRequest.credentials).toBe('include')
  })

  it('sends create, update and delete mutations with CSRF protection', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-plan' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(plan), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-plan' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(plan), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-plan' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(createAdminPlan(input)).resolves.toEqual(plan)
    await expect(updateAdminPlan('plan-1', input)).resolves.toEqual(plan)
    await expect(deleteAdminPlan('plan-1')).resolves.toBeUndefined()

    const createRequest = fetchMock.mock.calls[1]?.[0] as Request
    const updateRequest = fetchMock.mock.calls[3]?.[0] as Request
    const deleteRequest = fetchMock.mock.calls[5]?.[0] as Request
    expect(new URL(createRequest.url).pathname).toBe('/api/v1/admin/plans')
    expect(createRequest.method).toBe('POST')
    expect(createRequest.credentials).toBe('include')
    expect(createRequest.headers.get('X-CSRF-Token')).toBe('csrf-plan')
    await expect(createRequest.clone().json()).resolves.toEqual(input)
    expect(new URL(updateRequest.url).pathname).toBe('/api/v1/admin/plans/plan-1')
    expect(updateRequest.method).toBe('PUT')
    expect(updateRequest.credentials).toBe('include')
    expect(updateRequest.headers.get('X-CSRF-Token')).toBe('csrf-plan')
    await expect(updateRequest.clone().json()).resolves.toEqual(input)
    expect(new URL(deleteRequest.url).pathname).toBe('/api/v1/admin/plans/plan-1')
    expect(deleteRequest.method).toBe('DELETE')
    expect(deleteRequest.credentials).toBe('include')
    expect(deleteRequest.headers.get('X-CSRF-Token')).toBe('csrf-plan')
  })
})

describe('admin normative catalog API', () => {
  const catalog = {
    norms: [],
    obligations: [],
    rules: [],
    parameters: [],
    audits: [],
    formulas_require_expert_review: true,
  }

  it('loads normative data from the secured database-backed aggregate', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(catalog), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminNormativeCatalog()).resolves.toEqual(catalog)
    const catalogRequest = requestAt(fetchMock, 0)
    expect(new URL(catalogRequest.url).pathname).toBe('/api/v1/admin/normative-catalog')
    expect(catalogRequest.method).toBe('GET')
    expect(catalogRequest.credentials).toBe('include')
  })

  it('sends CSRF-protected create and version/update requests', async () => {
    const created = { id: 'norm-1', nombre: 'Norma prueba' }
    const updated = { id: 'norm-1', nombre: 'Norma actualizada' }
    const input = { nombre: 'Norma prueba', estado: 'BORRADOR' }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-normative' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(created), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-normative' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(updated), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(createAdminNormativeRecord('norms', input)).resolves.toEqual(created)
    await expect(updateAdminNormativeRecord('norms', 'norm-1/unsafe', input)).resolves.toEqual(updated)

    const createRequest = requestAt(fetchMock, 1)
    const updateRequest = requestAt(fetchMock, 3)
    expect(new URL(createRequest.url).pathname).toBe('/api/v1/admin/normative-catalog/norms')
    expect(createRequest.method).toBe('POST')
    expect(createRequest.credentials).toBe('include')
    expect(createRequest.headers.get('X-CSRF-Token')).toBe('csrf-normative')
    await expect(createRequest.clone().json()).resolves.toEqual(input)
    expect(new URL(updateRequest.url).pathname)
      .toBe('/api/v1/admin/normative-catalog/norms/norm-1%2Funsafe')
    expect(updateRequest.method).toBe('PUT')
    expect(updateRequest.credentials).toBe('include')
    expect(updateRequest.headers.get('X-CSRF-Token')).toBe('csrf-normative')
    await expect(updateRequest.clone().json()).resolves.toEqual(input)
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/security/csrf-token', { credentials: 'include' })
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/v1/security/csrf-token', { credentials: 'include' })
  })

  it('uses generated rule workflow routes and CSRF for submit, review, and publish', async () => {
    const result = { id: 'rule-1', estado_publicacion: 'EN_REVISION' }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-normative' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(result), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-normative' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(result), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-normative' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(result), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const submit = { motivo: 'Revisar fuente y vigencia' }
    const review = {
      decision: 'APROBAR' as const,
      formula_fecha_validada: true,
      formula_monto_validada: false,
      motivo: 'La fórmula de fecha fue revisada',
    }
    const publish = { motivo: 'Publicar la versión revisada' }
    await expect(submitAdminNormativeRuleReview('rule-1/unsafe', submit)).resolves.toEqual(result)
    await expect(reviewAdminNormativeRule('rule-1/unsafe', review)).resolves.toEqual(result)
    await expect(publishAdminNormativeRule('rule-1/unsafe', publish)).resolves.toEqual(result)

    for (const index of [1, 3, 5]) {
      const request = requestAt(fetchMock, index)
      expect(request.method).toBe('POST')
      expect(request.credentials).toBe('include')
      expect(request.headers.get('X-CSRF-Token')).toBe('csrf-normative')
    }
    expect(new URL(requestAt(fetchMock, 1).url).pathname)
      .toBe('/api/v1/admin/normative-catalog/rules/rule-1%2Funsafe/submit-review')
    expect(new URL(requestAt(fetchMock, 3).url).pathname)
      .toBe('/api/v1/admin/normative-catalog/rules/rule-1%2Funsafe/review')
    expect(new URL(requestAt(fetchMock, 5).url).pathname)
      .toBe('/api/v1/admin/normative-catalog/rules/rule-1%2Funsafe/publish')
    await expect(requestAt(fetchMock, 1).clone().json()).resolves.toEqual(submit)
    await expect(requestAt(fetchMock, 3).clone().json()).resolves.toEqual(review)
    await expect(requestAt(fetchMock, 5).clone().json()).resolves.toEqual(publish)
  })
})

describe('admin financial catalog API', () => {
  it('loads the database aggregate and protects create/update writes with CSRF', async () => {
    const catalog = {
      concepts: [], cluster_concepts: [], magnitudes: [], indicators: [],
      cluster_indicators: [], benchmarks: [], clusters: [], audits: [], current_date: '2026-10-02',
    }
    const created = { id: 'benchmark-1', fuente: 'https://example.org/data' }
    const updated = { id: 'benchmark-1', fuente: 'https://example.org/updated' }
    const input = { fuente: 'https://example.org/data', cantidad_muestra: 50 }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(catalog), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-financial' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(created), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-financial' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(updated), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminFinancialCatalog()).resolves.toEqual(catalog)
    await expect(createAdminFinancialRecord('benchmarks', input)).resolves.toEqual(created)
    await expect(updateAdminFinancialRecord('benchmarks', 'benchmark/1', input)).resolves.toEqual(updated)

    const catalogRequest = requestAt(fetchMock, 0)
    const createRequest = requestAt(fetchMock, 2)
    const updateRequest = requestAt(fetchMock, 4)
    expect(new URL(catalogRequest.url).pathname).toBe('/api/v1/admin/financial-catalog')
    expect(catalogRequest.method).toBe('GET')
    expect(catalogRequest.credentials).toBe('include')
    expect(new URL(createRequest.url).pathname).toBe('/api/v1/admin/financial-catalog/benchmarks')
    expect(createRequest.method).toBe('POST')
    expect(createRequest.credentials).toBe('include')
    expect(createRequest.headers.get('X-CSRF-Token')).toBe('csrf-financial')
    await expect(createRequest.clone().json()).resolves.toEqual(input)
    expect(new URL(updateRequest.url).pathname)
      .toBe('/api/v1/admin/financial-catalog/benchmarks/benchmark%2F1')
    expect(updateRequest.method).toBe('PUT')
    expect(updateRequest.credentials).toBe('include')
    expect(updateRequest.headers.get('X-CSRF-Token')).toBe('csrf-financial')
    await expect(updateRequest.clone().json()).resolves.toEqual(input)
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/security/csrf-token', { credentials: 'include' })
    expect(fetchMock).toHaveBeenNthCalledWith(4, '/api/v1/security/csrf-token', { credentials: 'include' })
  })
})

describe('admin simulation catalog API', () => {
  it('loads the aggregate and protects scenario writes with CSRF', async () => {
    const catalog = { scenarios: [], audits: [] }
    const created = { id: 'scenario-1', codigo: 'ROADMAP_SCENARIO' }
    const updated = { id: 'scenario-1', codigo: 'ROADMAP_SCENARIO', activo: true }
    const input = { codigo: 'ROADMAP_SCENARIO', nombre: 'Escenario', activo: false }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(catalog), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-simulation' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(created), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-simulation' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(updated), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminSimulationCatalog()).resolves.toEqual(catalog)
    await expect(createAdminSimulationRecord('scenarios', input)).resolves.toEqual(created)
    await expect(updateAdminSimulationRecord('scenarios', 'scenario/1', input)).resolves.toEqual(updated)

    const catalogRequest = requestAt(fetchMock, 0)
    const createRequest = requestAt(fetchMock, 2)
    const updateRequest = requestAt(fetchMock, 4)
    expect(new URL(catalogRequest.url).pathname).toBe('/api/v1/admin/simulation-catalog')
    expect(catalogRequest.credentials).toBe('include')
    expect(new URL(createRequest.url).pathname).toBe('/api/v1/admin/simulation-catalog/scenarios')
    expect(createRequest.method).toBe('POST')
    expect(createRequest.credentials).toBe('include')
    expect(createRequest.headers.get('X-CSRF-Token')).toBe('csrf-simulation')
    await expect(createRequest.clone().json()).resolves.toEqual(input)
    expect(new URL(updateRequest.url).pathname)
      .toBe('/api/v1/admin/simulation-catalog/scenarios/scenario%2F1')
    expect(updateRequest.method).toBe('PUT')
    expect(updateRequest.credentials).toBe('include')
    expect(updateRequest.headers.get('X-CSRF-Token')).toBe('csrf-simulation')
    await expect(updateRequest.clone().json()).resolves.toEqual(input)
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/security/csrf-token', { credentials: 'include' })
    expect(fetchMock).toHaveBeenNthCalledWith(4, '/api/v1/security/csrf-token', { credentials: 'include' })
  })

  it('routes variable and result writes through their typed endpoints', async () => {
    const variableInput = { escenario_id: 'scenario-1', codigo: 'ingreso', nombre: 'Ingreso' }
    const variable = { id: 'variable-1', ...variableInput }
    const resultInput = {
      escenario_id: 'scenario-1', codigo: 'total', nombre: 'Total', formula: 'ingreso',
    }
    const result = { id: 'result-1', ...resultInput }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-simulation' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(variable), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-simulation' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(variable), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-simulation' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(result), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-simulation' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(result), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(createAdminSimulationRecord('variables', variableInput)).resolves.toEqual(variable)
    await expect(updateAdminSimulationRecord('variables', 'variable-1', variableInput)).resolves.toEqual(variable)
    await expect(createAdminSimulationRecord('results', resultInput)).resolves.toEqual(result)
    await expect(updateAdminSimulationRecord('results', 'result-1', resultInput)).resolves.toEqual(result)

    for (const [index, method, path, body] of [
      [1, 'POST', '/api/v1/admin/simulation-catalog/variables', variableInput],
      [3, 'PUT', '/api/v1/admin/simulation-catalog/variables/variable-1', variableInput],
      [5, 'POST', '/api/v1/admin/simulation-catalog/results', resultInput],
      [7, 'PUT', '/api/v1/admin/simulation-catalog/results/result-1', resultInput],
    ] as const) {
      const request = requestAt(fetchMock, index)
      expect(request.method).toBe(method)
      expect(new URL(request.url).pathname).toBe(path)
      expect(request.credentials).toBe('include')
      expect(request.headers.get('X-CSRF-Token')).toBe('csrf-simulation')
      await expect(request.clone().json()).resolves.toEqual(body)
    }
  })
})

describe('admin master catalog API', () => {
  it('loads the aggregate and protects create/update writes with CSRF', async () => {
    const catalog = {
      clusters: [], activities: [], structures: [], taxpayer_types: [], specialties: [], audits: [],
    }
    const created = { id: 'cluster-1', codigo: 'TEST_CLUSTER' }
    const updated = { ...created, nombre: 'Cluster actualizado' }
    const input = { codigo: 'TEST_CLUSTER', nombre: 'Cluster de prueba', activo: true }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(catalog), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-master' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(created), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-master' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(updated), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminMasterCatalog()).resolves.toEqual(catalog)
    await expect(createAdminMasterCatalogRecord('clusters', input)).resolves.toEqual(created)
    await expect(updateAdminMasterCatalogRecord('clusters', 'cluster/1', input)).resolves.toEqual(updated)

    const catalogRequest = requestAt(fetchMock, 0)
    const createRequest = requestAt(fetchMock, 2)
    const updateRequest = requestAt(fetchMock, 4)
    expect(new URL(catalogRequest.url).pathname).toBe('/api/v1/admin/master-catalog')
    expect(catalogRequest.credentials).toBe('include')
    expect(new URL(createRequest.url).pathname).toBe('/api/v1/admin/master-catalog/clusters')
    expect(createRequest.method).toBe('POST')
    expect(createRequest.credentials).toBe('include')
    expect(createRequest.headers.get('X-CSRF-Token')).toBe('csrf-master')
    await expect(createRequest.clone().json()).resolves.toEqual(input)
    expect(new URL(updateRequest.url).pathname)
      .toBe('/api/v1/admin/master-catalog/clusters/cluster%2F1')
    expect(updateRequest.method).toBe('PUT')
    expect(updateRequest.credentials).toBe('include')
    expect(updateRequest.headers.get('X-CSRF-Token')).toBe('csrf-master')
    await expect(updateRequest.clone().json()).resolves.toEqual(input)
  })
})

describe('admin tutorial catalog API', () => {
  it('loads the typed aggregate and sends CSRF-protected tutorial CRUD requests', async () => {
    const catalog = { modules: [{ codigo: 'TUTORIALES', nombre: 'Tutoriales' }], tutorials: [], audits: [] }
    const created = { id: 'tutorial-1', titulo: 'Tutorial API' }
    const updated = { ...created, estado: 'PUBLICADO' }
    const input: AdminTutorialWrite = {
      modulo: 'TUTORIALES', titulo: 'Tutorial API', descripcion: '', categoria: 'Inicio',
      audiencia: 'TODOS', url_video: 'https://media.example.test/video.mp4',
      url_miniatura: null, duracion_segundos: 90, estado: 'BORRADOR', orden_visualizacion: 1,
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(catalog), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-tutorial' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(created), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-tutorial' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(updated), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-tutorial' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminTutorialCatalog()).resolves.toEqual(catalog)
    await expect(createAdminTutorial(input)).resolves.toEqual(created)
    await expect(updateAdminTutorial('tutorial/1', input)).resolves.toEqual(updated)
    await expect(deleteAdminTutorial('tutorial/1')).resolves.toBeUndefined()

    const requests = [fetchMock.mock.calls[0]?.[0], fetchMock.mock.calls[2]?.[0],
      fetchMock.mock.calls[4]?.[0], fetchMock.mock.calls[6]?.[0]]
    expect(requests.map(request => request instanceof Request ? new URL(request.url).pathname : request))
      .toEqual([
        '/api/v1/admin/tutorials',
        '/api/v1/admin/tutorials',
        '/api/v1/admin/tutorials/tutorial%2F1',
        '/api/v1/admin/tutorials/tutorial%2F1',
      ])
    const [read, create, update, remove] = requests as Request[]
    expect(read.method).toBe('GET')
    expect(read.credentials).toBe('include')
    expect(create.method).toBe('POST')
    expect(create.credentials).toBe('include')
    expect(create.headers.get('X-CSRF-Token')).toBe('csrf-tutorial')
    await expect(create.text()).resolves.toBe(JSON.stringify(input))
    expect(update.method).toBe('PUT')
    expect(update.credentials).toBe('include')
    expect(update.headers.get('X-CSRF-Token')).toBe('csrf-tutorial')
    expect(remove.method).toBe('DELETE')
    expect(remove.credentials).toBe('include')
    expect(remove.headers.get('X-CSRF-Token')).toBe('csrf-tutorial')
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/v1/security/csrf-token', { credentials: 'include' })
    expect(fetchMock).toHaveBeenNthCalledWith(4, '/api/v1/security/csrf-token', { credentials: 'include' })
    expect(fetchMock).toHaveBeenNthCalledWith(6, '/api/v1/security/csrf-token', { credentials: 'include' })
  })

  it('normalizes typed tutorial API errors with status and API code', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: 'ADMIN_TUTORIAL_NOT_FOUND', message: 'No encontramos el tutorial.' },
    }), { status: 404 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminTutorialCatalog()).rejects.toMatchObject({
      name: 'ApiRequestError',
      code: 'ADMIN_TUTORIAL_NOT_FOUND',
      status: 404,
      message: 'No encontramos el tutorial.',
    })
  })
})

describe('admin operations and security alerts API', () => {
  it('sends history filters to the server so older matching rows are not missed', async () => {
    const operations = {
      incidents: [], logs: [], audits: [],
      has_more: { incidents: false, logs: false, audits: false },
      totals: { incidents: 106, logs: 0, audits: 0, incident_states: { ABIERTA: 106, REVISADA: 0, RESUELTA: 0 } },
      total: 1,
      filter_options: {
        incidents: { status: ['ABIERTA'], secondary: ['billing'] },
        logs: { status: [], secondary: [] },
        audits: { status: [], secondary: [] },
      },
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(operations), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminOperationsAudit(0, 'incidents', {
      q: 'incidencia antigua', status: 'ABIERTA', secondary: 'billing',
      date_from: '2026-11-16', date_to: '2026-11-16',
    })).resolves.toEqual(operations)

    const request = fetchMock.mock.calls[0]?.[0] as Request
    expect(request).toBeInstanceOf(Request)
    expect(Object.fromEntries(new URL(request.url).searchParams)).toEqual({
      offset: '0', tab: 'incidents', q: 'incidencia antigua', status: 'ABIERTA',
      secondary: 'billing', date_from: '2026-11-16', date_to: '2026-11-16',
    })
    expect(request.credentials).toBe('include')
  })

  it('loads paged operations, derived alerts, and resolves incidents with CSRF', async () => {
    const operations = {
      incidents: [], logs: [], audits: [],
      has_more: { incidents: false, logs: true, audits: false },
    }
    const alerts = { ventana_minutos: 10, umbral_intentos: 3, items: [] }
    const incident = { id: 'incident-1', estado: 'RESUELTA' }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(operations), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(alerts), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-ops' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(incident), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminOperationsAudit(100)).resolves.toEqual(operations)
    await expect(getAdminSecurityAlerts()).resolves.toEqual(alerts)
    await expect(resolveAdminIncident('incident/1')).resolves.toEqual(incident)

    const operationsRequest = fetchMock.mock.calls[0]?.[0] as Request
    const alertsRequest = fetchMock.mock.calls[1]?.[0] as Request
    expect(new URL(operationsRequest.url).pathname).toBe('/api/v1/admin/operations-audit')
    expect(new URL(operationsRequest.url).searchParams.get('offset')).toBe('100')
    expect(operationsRequest.credentials).toBe('include')
    expect(new URL(alertsRequest.url).pathname).toBe('/api/v1/admin/security-alerts')
    expect(alertsRequest.credentials).toBe('include')

    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/v1/security/csrf-token', {
      credentials: 'include',
    })
    const incidentRequest = fetchMock.mock.calls[3]?.[0] as Request
    expect(incidentRequest).toBeInstanceOf(Request)
    expect(incidentRequest.url).toContain('/api/v1/admin/operations-audit/incidents/incident%2F1/resolve')
    expect(incidentRequest.method).toBe('POST')
    expect(incidentRequest.headers.get('X-CSRF-Token')).toBe('csrf-ops')
  })
})

describe('professional application API', () => {
  it('posts the application as multipart with CSRF and keeps file bytes out of JSON', async () => {
    const result = { estado: 'RECIBIDA' }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-application' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(result), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)
    const uploads = {
      cv: new File(['%PDF-1.7'], 'cv.pdf', { type: 'application/pdf' }),
      credencial: new File(['%PDF-1.7'], 'credential.pdf', { type: 'application/pdf' }),
      foto: new File(['png-bytes'], 'profile.png', { type: 'image/png' }),
    }
    const payload = {
      nombres: 'Ada',
      apellidos: 'Lovelace',
      correo: 'ada@example.com',
      telefono: '+593999111222',
      pais: 'Ecuador',
      ciudad: 'Quito',
      area_especializacion: 'Contabilidad y tributación',
      especialidad_principal: 'Tributación',
      trabajo_actual: 'Consultora',
      numero_licencia: 'MAT-1234',
      entidad_emisora: 'Colegio profesional',
      como_llego_safe: 'Referido',
      descripcion_profesional: 'Asesoría a empresas.',
      modalidad_atencion: 'AMBAS' as const,
      tarifa_referencial: '45.00',
      dias_disponibles: [1, 2, 3, 4, 5],
      hora_inicio_referencial: '09:00',
      hora_fin_referencial: '17:00',
      acepta_validacion: true,
      acepta_terminos: true,
    }

    await expect(submitProfessionalApplication(payload, uploads)).resolves.toEqual(result)

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/security/csrf-token', { credentials: 'include' })
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit]
    expect(url).toBe('/api/v1/professional-applications')
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('include')
    expect(init.headers).toEqual({ Accept: 'application/json', 'X-CSRF-Token': 'csrf-application' })
    expect(init.body).toBeInstanceOf(FormData)
    const form = init.body as FormData
    expect(form.get('dias_disponibles')).toBe('[1,2,3,4,5]')
    expect(form.get('modalidad_atencion')).toBe('AMBAS')
    expect(form.get('cv')).toBe(uploads.cv)
    expect(form.get('credencial')).toBe(uploads.credencial)
    expect(form.get('foto')).toBe(uploads.foto)
  })
})

describe('collaborator activation API', () => {
  it('sends the one-time token and new password through the generated operation', async () => {
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: undefined,
      response: new Response(null, { status: 204 }),
    } as never)

    await expect(activateCollaboratorAccount('opaque-activation-token-value', 'Reloj-Menta-Cafe-382!'))
      .resolves.toBeUndefined()

    expect(postSpy).toHaveBeenCalledWith('/api/v1/auth/activate-collaborator', {
      body: { token: 'opaque-activation-token-value', password: 'Reloj-Menta-Cafe-382!' },
    })
  })
})

describe('collaborator self-service profile API', () => {
  it('loads only the authenticated collaborator profile without an ID in the URL', async () => {
    const profile = {
      id: 'collaborator-1',
      nombres: 'Ada',
      apellidos: 'Lovelace',
      correo: 'ada@example.org',
      telefono: null,
      pais: 'Ecuador',
      ciudad: 'Quito',
      area_especializacion: 'Finanzas',
      profesion: 'Contadora',
      trabajo_actual: null,
      descripcion_profesional: 'Asesora a pequeñas empresas.',
      modalidad_atencion: 'VIRTUAL',
      pais_atencion: 'Ecuador',
      ciudad_atencion: 'Quito',
      zona_horaria: 'America/Guayaquil',
      tarifa_referencial: '92.50',
      anios_experiencia: 9,
      cv_presente: true,
      cv_visible: false,
      estado_disponibilidad: 'NO_DISPONIBLE',
    }
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: profile,
      response: new Response(JSON.stringify(profile), { status: 200 }),
    } as never)

    await expect(getMyCollaboratorProfile()).resolves.toEqual(profile)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/collaborators/me/profile')
  })

  it('patches editable profile fields through the generated operation', async () => {
    const updated = { id: 'collaborator-1', nombres: 'Ada María' }
    vi.spyOn(apiClient, 'PATCH').mockResolvedValue({
      data: updated,
      response: new Response(JSON.stringify(updated), { status: 200 }),
    } as never)
    const patch = { nombres: 'Ada María', profesion: 'Asesora financiera' }

    await expect(updateMyCollaboratorProfile(patch)).resolves.toEqual(updated)
    expect(apiClient.PATCH).toHaveBeenCalledWith('/api/v1/collaborators/me/profile', { body: patch })
  })
})

describe('collaborator self-service services API', () => {
  it('lists the authenticated collaborator services through the generated operation', async () => {
    const services = { items: [], total: 0, page: 2, page_size: 100 }
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: services,
      response: new Response(JSON.stringify(services), { status: 200 }),
    } as never)

    await expect(getMyCollaboratorServices(2, true)).resolves.toEqual(services)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/collaborators/me/services', {
      params: { query: { page: 2, page_size: 100, active_only: true } },
    })
  })

  it('creates a service through the generated operation with its idempotency key', async () => {
    const service = { id: 'service-1', nombre: 'Asesoría' }
    vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: service,
      response: new Response(JSON.stringify(service), { status: 201 }),
    } as never)
    const payload = {
      nombre: 'Asesoría', descripcion: null, duracion_estimada_minutos: 60,
      tarifa_referencial: '50.00', modalidad: 'VIRTUAL' as const, icon_key: 'accounting' as const,
    }

    await expect(createMyCollaboratorService(payload, 'service-create-1')).resolves.toEqual(service)
    expect(apiClient.POST).toHaveBeenCalledWith('/api/v1/collaborators/me/services', {
      params: { header: { 'Idempotency-Key': 'service-create-1' } },
      body: payload,
    })
  })

  it('updates the owned service through its generated path operation', async () => {
    const service = { id: 'service-1', activo: false }
    vi.spyOn(apiClient, 'PATCH').mockResolvedValue({
      data: service,
      response: new Response(JSON.stringify(service), { status: 200 }),
    } as never)
    const payload = { activo: false }

    await expect(updateMyCollaboratorService('service-1', payload)).resolves.toEqual(service)
    expect(apiClient.PATCH).toHaveBeenCalledWith('/api/v1/collaborators/me/services/{service_id}', {
      params: { path: { service_id: 'service-1' } },
      body: payload,
    })
  })
})

describe('collaborator request response API', () => {
  it('lists requests with generated pagination parameters', async () => {
    const requests = { items: [], total: 0, page: 2, page_size: 50, total_pages: 0 }
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: requests,
      response: new Response(JSON.stringify(requests), { status: 200 }),
    } as never)

    await expect(getMyCollaboratorRequests(2)).resolves.toEqual(requests)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/collaborators/me/requests', {
      params: { query: { page: 2, page_size: 50 } },
    })
  })

  it('loads request detail through its generated owned path', async () => {
    const detail = { id: 'request-1', estado: 'ENVIADA' }
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: detail,
      response: new Response(JSON.stringify(detail), { status: 200 }),
    } as never)

    await expect(getMyCollaboratorRequest('request/1')).resolves.toEqual(detail)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/collaborators/me/requests/{request_id}', {
      params: { path: { request_id: 'request/1' } },
    })
  })

  it('accepts the authenticated request through its generated operation without a body', async () => {
    const accepted = { id: 'request-1', estado: 'CONTACTO_LIBERADO' }
    vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: accepted,
      response: new Response(JSON.stringify(accepted), { status: 200 }),
    } as never)

    await expect(acceptMyCollaboratorRequest('request/1')).resolves.toEqual(accepted)
    expect(apiClient.POST).toHaveBeenCalledWith('/api/v1/collaborators/me/requests/{request_id}/accept', {
      params: { path: { request_id: 'request/1' } },
    })
  })

  it('sends an optional meeting link through the generated acceptance operation', async () => {
    const accepted = { id: 'request-1', estado: 'CONTACTO_LIBERADO' }
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: accepted,
      response: new Response(JSON.stringify(accepted), { status: 200 }),
    } as never)
    const link = 'https://meet.example/safe-session'

    await expect(acceptMyCollaboratorRequest('request-1', { enlace_reunion: link }))
      .resolves.toEqual(accepted)
    expect(postSpy).toHaveBeenCalledWith('/api/v1/collaborators/me/requests/{request_id}/accept', {
      params: { path: { request_id: 'request-1' } },
      body: { enlace_reunion: link },
    })
  })

  it('rejects with the collaborator supplied reason through the generated operation', async () => {
    const rejected = { id: 'request-1', estado: 'RECHAZADA' }
    vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: rejected,
      response: new Response(JSON.stringify(rejected), { status: 200 }),
    } as never)
    const reason = 'No puedo atender esta solicitud en el horario indicado.'

    await expect(rejectMyCollaboratorRequest('request-1', reason)).resolves.toEqual(rejected)
    expect(apiClient.POST).toHaveBeenCalledWith('/api/v1/collaborators/me/requests/{request_id}/reject', {
      params: { path: { request_id: 'request-1' } },
      body: { motivo: reason },
    })
  })
})

describe('marketplace profile API', () => {
  afterEach(() => vi.restoreAllMocks())

  it('creates a company review through the generated operation', async () => {
    const review = { id: 'review-1', calificacion: 5, comentario: 'Excelente', estado: 'PUBLICADA', created_at: '2026-10-01T10:00:00Z' }
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: review,
      response: new Response(JSON.stringify(review), { status: 201 }),
    } as never)

    await expect(createMarketplaceCompanyReview('request/1', { calificacion: 5, comentario: 'Excelente' }))
      .resolves.toEqual(review)
    expect(postSpy).toHaveBeenCalledWith('/api/v1/marketplace/requests/{request_id}/reviews', {
      params: { path: { request_id: 'request/1' } },
      body: { calificacion: 5, comentario: 'Excelente' },
    })
  })

  it('deduplicates identical in-flight profile reads', async () => {
    const profile = { profesional: { id: 'professional-1' }, especialidades: [], servicios: [], horarios: [] }
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: profile,
      response: new Response(JSON.stringify(profile), { status: 200 }),
    } as never)

    const [first, second] = await Promise.all([
      getMarketplaceProfessionalProfile('professional-1'),
      getMarketplaceProfessionalProfile('professional-1'),
    ])

    expect(first).toEqual(profile)
    expect(second).toEqual(profile)
    expect(getSpy).toHaveBeenCalledTimes(1)
  })

  it('loads a public profile, paginated reviews, and service availability with encoded IDs', async () => {
    const profile = { profesional: { id: 'professional/1' }, especialidades: [], servicios: [], horarios: [] }
    const reviews = { items: [], total: 0, page: 0, page_size: 6, total_pages: 0 }
    const availability = { zona_horaria: 'America/Guayaquil', fecha_desde: '2026-10-02', fecha_hasta: '2026-10-05', dias: [] }
    const getSpy = vi.spyOn(apiClient, 'GET')
      .mockResolvedValueOnce({ data: profile, response: new Response(JSON.stringify(profile), { status: 200 }) } as never)
      .mockResolvedValueOnce({ data: reviews, response: new Response(JSON.stringify(reviews), { status: 200 }) } as never)
      .mockResolvedValueOnce({ data: availability, response: new Response(JSON.stringify(availability), { status: 200 }) } as never)

    await expect(getMarketplaceProfessionalProfile('professional/1')).resolves.toEqual(profile)
    await expect(getMarketplaceProfessionalReviews('professional/1', {
      calificacion: 5, orden: 'MEJOR_VALORADAS', page: 2, pageSize: 3,
    })).resolves.toEqual(reviews)
    await expect(getMarketplaceAvailability('professional/1', {
      serviceId: 'service 1', fechaDesde: '2026-10-02', dias: 4,
    })).resolves.toEqual(availability)

    expect(getSpy).toHaveBeenNthCalledWith(1, '/api/v1/marketplace/professionals/{professional_id}', {
      params: { path: { professional_id: 'professional/1' } },
    })
    expect(getSpy).toHaveBeenNthCalledWith(2, '/api/v1/marketplace/professionals/{professional_id}/reviews', {
      params: { path: { professional_id: 'professional/1' }, query: {
        calificacion: 5, orden: 'MEJOR_VALORADAS', page: 2, page_size: 3,
      } },
    })
    expect(getSpy).toHaveBeenNthCalledWith(3, '/api/v1/marketplace/professionals/{professional_id}/availability', {
      params: { path: { professional_id: 'professional/1' }, query: {
        service_id: 'service 1', fecha_desde: '2026-10-02', dias: 4,
      } },
    })
  })

  it('creates a reservation through the generated operation with an idempotency key', async () => {
    const reservation = {
      id: 'request-1',
      servicio_id: 'service-1',
      estado: 'PENDIENTE_PAGO',
      fecha_preferida: '2026-10-02',
      hora_preferida: '09:00:00',
      descripcion: 'Necesito asesoría',
      monto_cotizado: '67.25',
      moneda: 'USD',
      hold_expira_at: '2026-10-01T09:40:00Z',
      created_at: '2026-10-01T09:30:00Z',
    }
    vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: reservation,
      response: new Response(JSON.stringify(reservation), { status: 201 }),
    } as never)
    const payload = {
      servicio_id: 'service-1',
      fecha_preferida: '2026-10-02',
      hora_preferida: '09:00',
      descripcion: 'Necesito asesoría',
    }

    await expect(createMarketplaceReservation(
      'professional/1',
      payload,
      'intent-key-12345678',
    )).resolves.toEqual(reservation)

    expect(apiClient.POST).toHaveBeenCalledWith('/api/v1/marketplace/professionals/{professional_id}/requests', {
      params: {
        path: { professional_id: 'professional/1' },
        header: { 'Idempotency-Key': 'intent-key-12345678' },
      },
      body: payload,
    })
  })

  it('reads marketplace payment status through the generated operation', async () => {
    const status = { solicitud_id: 'request-1', solicitud_estado: 'PENDIENTE_PAGO' }
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: status,
      response: new Response(JSON.stringify(status), { status: 200 }),
    } as never)

    await expect(getMarketplacePaymentStatus('request/1')).resolves.toEqual(status)
    expect(apiClient.GET).toHaveBeenCalledWith(
      '/api/v1/marketplace/requests/{request_id}/payment-status',
      { params: { path: { request_id: 'request/1' } } },
    )
  })

  it('creates an idempotent payment, reads status, and simulates only a named mock outcome', async () => {
    const status = {
      solicitud_id: 'request-1',
      solicitud_estado: 'PENDIENTE_PAGO',
      hold_expira_at: '2026-10-01T09:40:00Z',
      hold_vigente: true,
      simulacion_permitida: true,
      pago: {
        id: 'payment-1',
        estado: 'PENDIENTE',
        monto: '67.25',
        moneda: 'USD',
        comision_porcentaje: '0.00',
        comision: '0.00',
        neto_profesional: '67.25',
        proveedor: 'SAFE_MOCK',
        fecha_intento: '2026-10-01T09:30:00Z',
        fecha_confirmacion: null,
        contacto_liberado_at: null,
      },
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-payment' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(status), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(status), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-payment' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(status), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(createMarketplaceCheckoutIntent('request/1', 'payment-key-12345678'))
      .resolves.toEqual(status)
    await expect(getMarketplacePaymentStatus('request/1')).resolves.toEqual(status)
    await expect(simulateMarketplacePaymentEvent('payment-1', 'payment.succeeded'))
      .resolves.toEqual(status)

    const checkoutRequest = fetchMock.mock.calls[1]?.[0] as Request
    expect(checkoutRequest).toBeInstanceOf(Request)
    expect(checkoutRequest.url).toContain('/api/v1/marketplace/requests/request%2F1/checkout-intents')
    expect(checkoutRequest.method).toBe('POST')
    expect(checkoutRequest.credentials).toBe('include')
    expect(checkoutRequest.headers.get('X-CSRF-Token')).toBe('csrf-payment')
    expect(checkoutRequest.headers.get('Idempotency-Key')).toBe('payment-key-12345678')
    await expect(checkoutRequest.text()).resolves.toBe('{}')
    const paymentStatusRequest = fetchMock.mock.calls[2]?.[0] as Request
    expect(paymentStatusRequest).toBeInstanceOf(Request)
    expect(paymentStatusRequest.url).toContain('/api/v1/marketplace/requests/request%2F1/payment-status')
    expect(paymentStatusRequest.credentials).toBe('include')
    const eventRequest = fetchMock.mock.calls[4]?.[0] as Request
    expect(eventRequest).toBeInstanceOf(Request)
    expect(eventRequest.url).toContain('/api/v1/me/mock-marketplace-payments/payment-1/events')
    expect(eventRequest.method).toBe('POST')
    expect(eventRequest.headers.get('X-CSRF-Token')).toBe('csrf-payment')
    await expect(eventRequest.text()).resolves.toBe(JSON.stringify({ type: 'payment.succeeded' }))
  })

  it('lists company requests with server filters and loads an encoded private detail', async () => {
    const response = { items: [], total: 0, page: 1, page_size: 10, total_pages: 0 }
    const detail = { id: 'request-1', estado: 'ENVIADA', contacto_profesional: null }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(response), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(detail), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getMarketplaceRequests({ estado: 'RECHAZADA', page: 1, pageSize: 10 }))
      .resolves.toEqual(response)
    await expect(getMarketplaceRequest('request/1')).resolves.toEqual(detail)
    const [listRequest, detailsRequest] = fetchMock.mock.calls.map(([request]) => request as Request)
    const listUrl = new URL(listRequest!.url)
    expect(listUrl.pathname).toBe('/api/v1/marketplace/requests')
    expect(Object.fromEntries(listUrl.searchParams)).toEqual({ page: '1', page_size: '10', estado: 'RECHAZADA' })
    expect(listRequest!.credentials).toBe('include')
    expect(new URL(detailsRequest!.url).pathname).toBe('/api/v1/marketplace/requests/request%2F1')
    expect(detailsRequest!.credentials).toBe('include')
  })
})

describe('typed notification API', () => {
  afterEach(() => vi.restoreAllMocks())

  it('uses generated routes for company and collaborator notification inboxes', async () => {
    const inbox = { items: [] }
    const markedRead = { id: 'notice/1', leida: true, read_at: '2026-10-29T12:00:00Z' }
    const preferences = { items: [{ categoria: 'NEW_REQUEST', correo_activo: true, frecuencia: 'INMEDIATA' }] }
    const preference = { categoria: 'NEW_REQUEST', correo_activo: false, frecuencia: 'SEMANAL' }
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: inbox,
      response: new Response(JSON.stringify(inbox), { status: 200 }),
    } as never)
    const patchSpy = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({
      data: markedRead,
      response: new Response(JSON.stringify(markedRead), { status: 200 }),
    } as never)

    await expect(getNotifications()).resolves.toEqual(inbox)
    await expect(markNotificationRead('notice/1')).resolves.toEqual(markedRead)
    getSpy.mockResolvedValueOnce({
      data: preferences,
      response: new Response(JSON.stringify(preferences), { status: 200 }),
    } as never)
    await expect(getCollaboratorNotificationPreferences()).resolves.toEqual(preferences)
    patchSpy.mockResolvedValueOnce({
      data: preference,
      response: new Response(JSON.stringify(preference), { status: 200 }),
    } as never)
    await expect(updateCollaboratorNotificationPreference('NEW_REQUEST', {
      correo_activo: false,
      frecuencia: 'SEMANAL',
    })).resolves.toEqual(preference)
    await expect(getCollaboratorNotifications()).resolves.toEqual(inbox)
    await expect(markCollaboratorNotificationRead('notice/1')).resolves.toEqual(markedRead)

    expect(getSpy).toHaveBeenNthCalledWith(1, '/api/v1/notifications', {
      params: { query: { cursor: undefined, limit: undefined } },
    })
    expect(patchSpy).toHaveBeenNthCalledWith(1, '/api/v1/notifications/{notification_id}/read', {
      params: { path: { notification_id: 'notice/1' } },
    })
    expect(getSpy).toHaveBeenNthCalledWith(2, '/api/v1/collaborators/me/notification-preferences')
    expect(patchSpy).toHaveBeenNthCalledWith(2, '/api/v1/collaborators/me/notification-preferences/{category}', {
      params: { path: { category: 'NEW_REQUEST' } },
      body: { correo_activo: false, frecuencia: 'SEMANAL' },
    })
    expect(getSpy).toHaveBeenNthCalledWith(3, '/api/v1/collaborators/me/notifications', {
      params: { query: { cursor: undefined, limit: undefined } },
    })
    expect(patchSpy).toHaveBeenNthCalledWith(3, '/api/v1/collaborators/me/notifications/{notification_id}/read', {
      params: { path: { notification_id: 'notice/1' } },
    })
  })
})

describe('company data export API', () => {
  it('downloads the owner-scoped JSON as a Blob using the session cookie', async () => {
    const payload = { schema_version: 1, kind: 'diagnostic', company_id: 'company / 1', data: {} }
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const blob = await getCompanyExport('company / 1', 'diagnostic')

    expect(await blob.text()).toBe(JSON.stringify(payload))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/companies/company%20%2F%201/exports/diagnostic',
      { credentials: 'include', headers: { Accept: 'application/json' } },
    )
  })

  it('keeps the stable resource-limit error for an oversized export', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: 'EXPORT_RESOURCE_LIMIT', message: 'Demasiado grande.' } }),
        { status: 413, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCompanyExport('company-1', 'financial')).rejects.toMatchObject({
      code: 'EXPORT_RESOURCE_LIMIT',
      status: 413,
    })
  })
})

describe('account data export API', () => {
  it('downloads the session account export as a JSON Blob', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"formato":"safe-account-export/v1"}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const blob = await getAccountExport()

    expect(await blob.text()).toContain('safe-account-export/v1')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/account/export',
      { credentials: 'include', headers: { Accept: 'application/json' } },
    )
  })

  it('surfaces the stable role error for admin accounts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: 'ACCOUNT_EXPORT_ROLE_FORBIDDEN', message: 'No disponible.' } }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    ))
    await expect(getAccountExport()).rejects.toMatchObject({ code: 'ACCOUNT_EXPORT_ROLE_FORBIDDEN', status: 403 })
  })
})

describe('company obligations API', () => {
  it('lists a bounded due-date range, generates idempotently and records user completion', async () => {
    const obligations = {
      empresa_id: 'company-1',
      fecha_limite_desde: '2026-08-01',
      fecha_limite_hasta: '2027-07-31',
      items: [],
    }
    const generation = { created_count: 2, existing_count: 0, skipped: [] }
    const completion = {
      id: 'obligation-1',
      estado: 'CUMPLIDA',
      fecha_cumplimiento: '2026-09-29T12:00:00Z',
      notas: null,
      verificacion_externa: false,
      mensaje: 'Marcada como cumplida por ti.',
    }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(obligations), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-generate' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(generation), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-complete' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(completion), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCompanyObligations('company-1', '2026-08-01', '2027-07-31', '2026-09-29'))
      .resolves.toEqual(obligations)
    await expect(generateCompanyObligations('company-1', '2026-08-01', '2027-07-01'))
      .resolves.toEqual(generation)
    await expect(completeCompanyObligation('company-1', 'obligation-1'))
      .resolves.toEqual(completion)

    const listRequest = fetchMock.mock.calls[0]?.[0] as Request
    expect(new URL(listRequest.url).pathname).toBe('/api/v1/companies/company-1/obligations')
    expect(Object.fromEntries(new URL(listRequest.url).searchParams)).toEqual({
      fecha_limite_desde: '2026-08-01', fecha_limite_hasta: '2027-07-31', as_of: '2026-09-29',
    })
    expect(listRequest.credentials).toBe('include')

    const generateRequest = fetchMock.mock.calls[2]?.[0] as Request
    expect(new URL(generateRequest.url).pathname).toBe('/api/v1/companies/company-1/obligations/generate')
    expect(generateRequest.method).toBe('POST')
    expect(generateRequest.headers.get('X-CSRF-Token')).toBe('csrf-generate')
    await expect(generateRequest.clone().json()).resolves.toEqual({
      periodo_desde: '2026-08-01', periodo_hasta: '2027-07-01',
    })

    const completeRequest = fetchMock.mock.calls[4]?.[0] as Request
    expect(new URL(completeRequest.url).pathname)
      .toBe('/api/v1/companies/company-1/obligations/obligation-1/complete')
    expect(completeRequest.method).toBe('PATCH')
    expect(completeRequest.headers.get('X-CSRF-Token')).toBe('csrf-complete')
    await expect(completeRequest.clone().json()).resolves.toEqual({ notas: null })
  })
})

describe('subscription payments API', () => {
  it('loads account-scoped payment history', async () => {
    const rows = [{
      id: 'payment-1', estado: 'PENDIENTE', monto: '29.00', moneda: 'USD', referencia: 'mock_1',
      fecha_intento: '2026-09-29T12:00:00Z', fecha_confirmacion: null, plan_codigo: 'ESENCIAL',
      plan_nombre: 'Plan Esencial', proveedor: 'SAFE_MOCK', factura: null, mensaje: null,
    }]
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(rows), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getMyPayments()).resolves.toEqual(rows)
    const request = requestAt(fetchMock, 0)
    expect(new URL(request.url).pathname).toBe('/api/v1/me/payments')
    expect(request.method).toBe('GET')
  })

  it('posts checkout with CSRF and a stable idempotency key', async () => {
    const payment = { id: 'payment-1', estado: 'PENDIENTE', monto: '29.00', moneda: 'USD' }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-payment' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payment), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(createCheckoutIntent('ESENCIAL', 'same-key-on-retry')).resolves.toEqual(payment)
    const request = requestAt(fetchMock, 1)
    expect(new URL(request.url).pathname).toBe('/api/v1/me/subscription/checkout-intents')
    expect(request.method).toBe('POST')
    expect(request.headers.get('X-CSRF-Token')).toBe('csrf-payment')
    expect(request.headers.get('Idempotency-Key')).toBe('same-key-on-retry')
    await expect(request.clone().json()).resolves.toEqual({ plan_code: 'ESENCIAL' })
  })

  it('accepts backend-configured plan codes for checkout and scheduled changes', async () => {
    const subscription = { estado: 'PRUEBA', plan: { codigo: 'ESENCIAL' } }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-dynamic-plan' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'payment-custom' }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-dynamic-plan' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(subscription), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(createCheckoutIntent('ANALITICA', 'custom-plan-key')).resolves.toEqual({ id: 'payment-custom' })
    await expect(scheduleSubscriptionPlan('ANALITICA')).resolves.toEqual(subscription)
    const checkout = requestAt(fetchMock, 1)
    expect(new URL(checkout.url).pathname).toBe('/api/v1/me/subscription/checkout-intents')
    await expect(checkout.clone().json()).resolves.toEqual({ plan_code: 'ANALITICA' })
    const changePlan = requestAt(fetchMock, 3)
    expect(new URL(changePlan.url).pathname).toBe('/api/v1/me/subscription/change-plan')
    await expect(changePlan.clone().json()).resolves.toEqual({ plan_code: 'ANALITICA' })
  })
})

describe('company tutorials API', () => {
  it('loads the authenticated account tutorial catalog', async () => {
    const tutorials = [{
      id: 'tutorial-1', titulo: 'Primeros pasos', descripcion: 'Descripción', categoria: 'Inicio',
      url_video: null, url_miniatura: null, duracion_segundos: 90, orden_visualizacion: 1,
      published_at: null, estado: 'PUBLICADO', audiencia: 'EMPRESA', recurso_disponible: false,
    }]
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: tutorials,
      response: new Response(JSON.stringify(tutorials), { status: 200 }),
    } as never)

    await expect(getMyTutorials()).resolves.toEqual(tutorials)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/me/tutorials')
  })
})

describe('collaborator tutorials API', () => {
  it('loads the authenticated collaborator catalog from its audience-scoped route', async () => {
    const tutorials = [{
      id: 'tutorial-collaborator', titulo: 'Gestiona solicitudes', descripcion: 'Descripción',
      categoria: 'Solicitudes', url_video: null, url_miniatura: null, duracion_segundos: 90,
      orden_visualizacion: 1, published_at: null, estado: 'PUBLICADO',
      audiencia: 'COLABORADOR', recurso_disponible: false,
    }]
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: tutorials,
      response: new Response(JSON.stringify(tutorials), { status: 200 }),
    } as never)

    await expect(getMyCollaboratorTutorials()).resolves.toEqual(tutorials)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/collaborators/me/tutorials')
  })
})

describe('financial input schema API', () => {
  it('loads the schema bound to the active company session', async () => {
    const schema = {
      empresa_id: 'company-1', cluster: 'MANUFACTURA', conceptos: [{
        id: 'concept-1', codigo: 'INVENTARIOS', nombre: 'Inventarios', descripcion: null,
        bloque: 'ACTIVO', tipo_dato: 'NUMERICO', unidad: 'USD', obligatorio: true,
        regla_validacion: { min: 0 }, orden_visualizacion: 30,
      }],
    }
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: schema,
      response: new Response(JSON.stringify(schema), { status: 200 }),
    } as never)

    await expect(getMyFinancialInputSchema()).resolves.toEqual(schema)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/me/financial-input-schema')
  })
})

describe('financial drafts API', () => {
  const draft = {
    id: 'draft-1', empresa_id: 'company-1', periodo: '2026-08-01', periodo_cerrado: false,
    sin_actividad: false, cierre_completo: false, calidad_datos: 'BORRADOR', version: 1,
    revision_borrador: 3, estado: 'BORRADOR', cluster: 'SERVICIOS', utilidad_neta: '0.00',
    descuadre_balance: '0.00', balance_cuadrado: true, observaciones: null, valores: { CAPEX: '1.2500' },
  }

  it('fetches a typed draft for direct edit routes', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(draft), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCompanyFinancialDraft('company-1', 'draft-1')).resolves.toEqual(draft)
    const request = requestAt(fetchMock, 0)
    expect(new URL(request.url).pathname).toBe('/api/v1/companies/company-1/financial-drafts/draft-1')
    expect(request.credentials).toBe('include')
  })

  it('saves exact decimal strings with CSRF protection', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-finance' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(draft), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(saveCompanyFinancialDraft('company-1', {
      periodo: '2026-08-01', valores: { EFECTIVO: '0.00' }, eliminar: ['CAPEX'],
      revision_borrador: 2, observaciones: null,
    })).resolves.toEqual(draft)
    const request = requestAt(fetchMock, 1)
    expect(new URL(request.url).pathname).toBe('/api/v1/companies/company-1/financial-drafts')
    expect(request.method).toBe('PUT')
    expect(request.headers.get('X-CSRF-Token')).toBe('csrf-finance')
    expect(await request.clone().json()).toEqual({
      periodo: '2026-08-01', valores: { EFECTIVO: '0.00' }, eliminar: ['CAPEX'],
      revision_borrador: 2, observaciones: null, sin_actividad: false,
    })
  })
})

describe('financial confirmation API', () => {
  const record = {
    id: 'record-1', empresa_id: 'company-1', periodo: '2026-08-01', periodo_cerrado: false,
    sin_actividad: false, cierre_completo: true, calidad_datos: 'CIERRE_CONFIRMADO', version: 1,
    estado: 'VIGENTE', cluster: 'SERVICIOS', utilidad_neta: '2.00',
    descuadre_balance: '0.00', balance_cuadrado: true, observaciones: null, valores: { EFECTIVO: '100.00' },
  }

  it('loads all historical record states and exposes version detail', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([record]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(record), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getMyFinancialRecords()).resolves.toEqual([record])
    await expect(getCompanyFinancialRecord('company-1', 'record-1')).resolves.toEqual(record)
    expect(new URL(requestAt(fetchMock, 0).url).pathname).toBe('/api/v1/me/financial-records')
    expect(new URL(requestAt(fetchMock, 1).url).pathname)
      .toBe('/api/v1/companies/company-1/financial-records/record-1')
  })

  it('confirms a draft with CSRF protection and returns its persisted indicators', async () => {
    const confirmed = { ...record, indicadores: [] }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-confirm' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(confirmed), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(confirmCompanyFinancialRecord('company-1', 'draft-1')).resolves.toEqual(confirmed)
    const request = requestAt(fetchMock, 1)
    expect(new URL(request.url).pathname)
      .toBe('/api/v1/companies/company-1/financial-drafts/draft-1/confirm')
    expect(request.method).toBe('POST')
    expect(request.headers.get('X-CSRF-Token')).toBe('csrf-confirm')
  })

  it('loads persisted financial indicators and formula snapshots for a record', async () => {
    const results = [{
      id: 'indicator-1', registro_financiero_id: 'record-1', codigo: 'LIQ_01',
      factor: 'LIQUIDEZ', nombre: 'Liquidez corriente', descripcion: null, unidad: 'RATIO',
      valor: 2, semaforo: 'VERDE', estado_calculo: 'CALCULADO', version_formula: '1.0',
      formula: 'ACTIVO_CORRIENTE / PASIVO_CORRIENTE', magnitudes: [], metadata_snapshot_completa: true,
      fecha_corte: '2026-08-01', umbral_bueno: 1.5, umbral_regular: 1, mejor_si_mayor: true,
    }]
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(results), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCompanyFinancialIndicators('company/1', 'record 1')).resolves.toEqual(results)
    expect(new URL(requestAt(fetchMock, 0).url).pathname)
      .toBe('/api/v1/companies/company%2F1/financial-records/record%201/indicators')
  })

  it('loads a deduplicated historical and benchmark comparison for owned records', async () => {
    const result = {
      periodo_a: { id: 'record-a', periodo: '2026-07-01', version: 1 },
      periodo_b: { id: 'record-b', periodo: '2026-10-01', version: 1 },
      indicadores: [],
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(result), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const first = getCompanyFinancialRecordComparison('company/1', 'record a', 'record/b')
    const duplicate = getCompanyFinancialRecordComparison('company/1', 'record a', 'record/b')
    await expect(first).resolves.toEqual(result)
    await expect(duplicate).resolves.toEqual(result)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(new URL(requestAt(fetchMock, 0).url).pathname + new URL(requestAt(fetchMock, 0).url).search)
      .toBe('/api/v1/companies/company%2F1/financial-record-comparison?record_a_id=record%20a&record_b_id=record%2Fb')
  })

  it('loads the capped history of persisted indicators for the active company', async () => {
    const result = [{
      id: 'record-1', periodo: '2026-10-01', version: 1, estado: 'VIGENTE', indicadores: [],
    }]
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(result), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCompanyFinancialIndicatorHistory('company/1')).resolves.toEqual(result)
    expect(new URL(requestAt(fetchMock, 0).url).pathname + new URL(requestAt(fetchMock, 0).url).search)
      .toBe('/api/v1/companies/company%2F1/financial-indicator-history?limit=12')
  })
})

describe('public SAFE API client', () => {
  it('sends marketplace filters and server pagination as URL parameters', async () => {
    const result = {
      items: [], featured: [], especialidades: [], total: 0, page: 1, page_size: 6, total_pages: 0,
    }
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: result,
      response: new Response(JSON.stringify(result), { status: 200 }),
    } as never)

    await expect(getMarketplaceProfessionals({
      q: '  María José  ',
      especialidadId: 'specialty/1',
      modalidad: 'VIRTUAL',
      calificacionMinima: 4.5,
      tarifaMaxima: 40,
      orden: 'MENOR_PRECIO',
      page: 2,
      pageSize: 12,
    })).resolves.toEqual(result)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/marketplace/professionals', {
      params: { query: {
        q: 'María José', especialidad_id: 'specialty/1', modalidad: 'VIRTUAL',
        calificacion_minima: 4.5, tarifa_maxima: 40, orden: 'MENOR_PRECIO', page: 2, page_size: 12,
      } },
    })
  })

  it('omits blank optional marketplace filters', async () => {
    const result = { items: [], featured: [], especialidades: [], total: 0, page: 0, page_size: 6, total_pages: 0 }
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: result,
      response: new Response(JSON.stringify(result), { status: 200 }),
    } as never)

    await expect(getMarketplaceProfessionals({ orden: 'RELEVANCIA', page: 1, pageSize: 6 })).resolves.toEqual(result)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/marketplace/professionals', {
      params: { query: {
        q: undefined, especialidad_id: undefined, modalidad: undefined,
        calificacion_minima: undefined, tarifa_maxima: undefined,
        orden: 'RELEVANCIA', page: 1, page_size: 6,
      } },
    })
  })

  it('loads active plans from the backend catalog', async () => {
    const plans = [{ codigo: 'ESENCIAL', precio_mensual: '29.00', limits: { EMPRESAS: 1 }, modules: ['FINANZAS'] }]
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(plans), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getPublicPlans()).resolves.toEqual(plans)
    const request = requestAt(fetchMock, 0)
    expect(new URL(request.url).pathname).toBe('/api/v1/public/plans')
    expect(request.method).toBe('GET')
  })

  it('loads the current subscription from the authenticated backend endpoint', async () => {
    const subscription = { estado: 'PRUEBA', plan: { codigo: 'ESENCIAL' }, has_entitlements: true }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(subscription), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getMySubscription()).resolves.toEqual(subscription)
    const request = requestAt(fetchMock, 0)
    expect(new URL(request.url).pathname).toBe('/api/v1/me/subscription')
    expect(request.method).toBe('GET')
  })

  it('obtains CSRF and deletes a scheduled subscription plan change', async () => {
    const subscription = { estado: 'PRUEBA', proximo_plan: null }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-plan' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(subscription), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(cancelScheduledSubscriptionPlan()).resolves.toEqual(subscription)
    const request = requestAt(fetchMock, 1)
    expect(new URL(request.url).pathname).toBe('/api/v1/me/subscription/change-plan')
    expect(request.method).toBe('DELETE')
    expect(request.headers.get('X-CSRF-Token')).toBe('csrf-plan')
  })

  it('loads only safe payment-method metadata and maps it for the portal', async () => {
    const records = [{
      id: 'method-1', tipo: 'Tarjeta de crédito', marca: 'Visa', ultimos_cuatro: '4242',
      mes_expiracion: 9, anio_expiracion: 2032, predeterminado: true, estado: 'ACTIVO',
    }]
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(records), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getPaymentMethods()).resolves.toEqual([{
      id: 'method-1', tipo: 'Tarjeta de crédito', marca: 'Visa', ultimosCuatro: '4242',
      mesExpiracion: 9, anioExpiracion: 2032, predeterminado: true, estado: 'ACTIVO',
    }])
    const request = requestAt(fetchMock, 0)
    expect(new URL(request.url).pathname).toBe('/api/v1/me/payment-methods')
    expect(request.method).toBe('GET')
  })

  it('obtains CSRF and sends card data only to the mock tokenization endpoint', async () => {
    const response = [{
      id: 'method-1', tipo: 'Tarjeta de crédito', marca: 'Visa', ultimos_cuatro: '4242',
      mes_expiracion: 9, anio_expiracion: 2032, predeterminado: true, estado: 'ACTIVO',
    }]
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-card' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(response), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(createPaymentMethod({ pan: '4242 4242 4242 4242', cvc: '123', month: 9, year: 2032 }))
      .resolves.toMatchObject([{ id: 'method-1', ultimosCuatro: '4242' }])
    const request = requestAt(fetchMock, 1)
    expect(new URL(request.url).pathname).toBe('/api/v1/me/payment-methods')
    expect(request.method).toBe('POST')
    expect(request.headers.get('X-CSRF-Token')).toBe('csrf-card')
    await expect(request.clone().json()).resolves.toEqual({
      pan: '4242424242424242', cvc: '123', mes_expiracion: 9, anio_expiracion: 2032, tipo: 'Tarjeta de crédito',
    })
    expect(await request.clone().text()).not.toContain('token_proveedor')
  })

  it('loads server-owned onboarding catalogs through the generated API', async () => {
    const catalogs = { provincias: ['Pichincha'], actividades_economicas: [{ codigo: 'F4100' }] }
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: catalogs,
      response: new Response(JSON.stringify(catalogs), { status: 200 }),
    } as never)

    await expect(getCompanyOnboardingCatalogs()).resolves.toEqual(catalogs)
    expect(getSpy).toHaveBeenCalledWith('/api/v1/catalogs/company-onboarding')
  })

  it('validates the RUC through the generated API', async () => {
    const validation = { is_valid: true, normalized_ruc: '1792146739001', validation_level: 'FORMATO' }
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: validation,
      response: new Response(JSON.stringify(validation), { status: 200 }),
    } as never)

    await expect(validateCompanyRuc('1792146739001')).resolves.toEqual(validation)
    expect(postSpy).toHaveBeenCalledWith('/api/v1/catalogs/company-onboarding/validate-ruc', {
      body: { ruc: '1792146739001' },
    })
  })

  it('persists the complete company registration through the generated API', async () => {
    const result = { id: 'company-1', ruc: '1792146739001', estado: 'ACTIVA' }
    const payload = {
      ruc: '1792146739001',
      razon_social: 'Acme Ecuador',
      nombre_comercial: 'Acme',
      tipo_persona: 'JURIDICA' as const,
      estructura_societaria_id: 'structure-1',
      regimen_tributario: 'GENERAL',
      actividad_economica_id: 'activity-1',
      fecha_constitucion: '2020-01-15',
      numero_empleados: 12,
      lleva_contabilidad: true,
      agente_retencion: false,
      correo_empresarial: 'contacto@acme.example',
      telefono_empresarial: '+593 2 555 0101',
      sitio_web: null,
      representante: { nombre: 'Ada Lovelace', cedula: '1710034065' },
      provincia: 'Pichincha',
      ciudad: 'Quito',
      direccion: 'Av. SAFE 123',
    }
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: result,
      response: new Response(JSON.stringify(result), { status: 201 }),
    } as never)

    await expect(registerCompany(payload)).resolves.toEqual(result)
    expect(postSpy).toHaveBeenCalledWith('/api/v1/companies', { body: payload })
  })

  it('preserves field errors returned when company registration is rejected', async () => {
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      error: { error: {
        code: 'VALIDATION_ERROR',
        message: 'Revisa los datos enviados.',
        field_errors: { 'representante.cedula': ['El formato no es válido.'] },
      } },
      response: new Response(null, { status: 422 }),
    } as never)

    await expect(registerCompany({} as never)).rejects.toMatchObject({
      name: 'ApiRequestError',
      code: 'VALIDATION_ERROR',
      status: 422,
      fieldErrors: { 'representante.cedula': ['El formato no es válido.'] },
    })
    expect(postSpy).toHaveBeenCalledWith('/api/v1/companies', { body: {} })
  })

  it('loads only companies returned by the authenticated endpoint', async () => {
    const companies = [{ id: 'company-1', ruc: '1792146739001' }]
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: companies,
      response: new Response(JSON.stringify(companies), { status: 200 }),
    } as never)

    await expect(getOwnedCompanies()).resolves.toEqual(companies)
    expect(apiClient.GET).toHaveBeenCalledWith('/api/v1/companies')
  })

  it('loads a read-only tour marker through the generated API without writing demo data', async () => {
    const marker = {
      mode: 'TOUR',
      is_demo: true,
      read_only: true,
      dataset: 'frontend/src/portal/data/semilla-portal.ts',
      notice: 'Datos ficticios de referencia; no representan una empresa real.',
    } as const
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: marker,
      response: new Response(JSON.stringify(marker), { status: 200 }),
    } as never)

    await expect(getCompanyDemoMarker()).resolves.toEqual(marker)
    expect(getSpy).toHaveBeenCalledWith('/api/v1/tour/company-demo')
  })

  it('activates an owned company through the generated API', async () => {
    const result = { active_company_id: 'company/2' }
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: result,
      response: new Response(JSON.stringify(result), { status: 200 }),
    } as never)

    await expect(activateOwnedCompany('company/2')).resolves.toEqual(result)
    expect(postSpy).toHaveBeenCalledWith('/api/v1/companies/{company_id}/activate', {
      params: { path: { company_id: 'company/2' } },
    })
  })

  it('updates an owned company through the generated API', async () => {
    const patch = { nombre_comercial: 'Acme Actualizada', confirmar_datos_sensibles: false }
    const result = { id: 'company-1', nombre_comercial: patch.nombre_comercial }
    const patchSpy = vi.spyOn(apiClient, 'PATCH').mockResolvedValue({
      data: result,
      response: new Response(JSON.stringify(result), { status: 200 }),
    } as never)

    await expect(updateOwnedCompany('company-1', patch)).resolves.toEqual(result)
    expect(patchSpy).toHaveBeenCalledWith('/api/v1/companies/{company_id}', {
      params: { path: { company_id: 'company-1' } },
      body: patch,
    })
  })

  it('loads only the current published legal documents', async () => {
    const documents = [{ id: 'doc-1', type: 'TERMINOS' }]
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: documents,
      response: new Response(JSON.stringify(documents), { status: 200 }),
    } as never)

    await expect(getCurrentLegalDocuments()).resolves.toEqual(documents)
    expect(getSpy).toHaveBeenCalledWith('/api/v1/legal/documents/current')
  })

  it('sends TOTP with the second-factor login attempt', async () => {
    const session = { user: { email: 'ana@example.org', role: 'EMPRESA' } }
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: session,
      response: new Response(JSON.stringify(session), { status: 200 }),
    } as never)
    await expect(loginAccount('ana@example.org', 'CorrectHorseBattery123!', false, '123456')).resolves.toEqual(session)
    expect(postSpy).toHaveBeenCalledWith('/api/v1/auth/login', {
      body: { correo: 'ana@example.org', password: 'CorrectHorseBattery123!', recordarme: false, mfa_code: '123456' },
    })

    const challengeError = {
      error: { code: 'MFA_CODE_REQUIRED', message: 'Ingresa el código de tu aplicación de autenticación.' },
    }
    postSpy.mockResolvedValueOnce({
      error: challengeError,
      response: new Response(JSON.stringify(challengeError), { status: 401 }),
    } as never)
    await expect(loginAccount('ana@example.org', 'CorrectHorseBattery123!', false)).rejects.toMatchObject({
      code: 'MFA_CODE_REQUIRED',
      status: 401,
      message: 'Ingresa el código de tu aplicación de autenticación.',
    })
  })

  it('obtains CSRF and maps account/profile preference updates to the API contract', async () => {
    const account = { email: 'ana@example.org', nombres: 'Ana' }
    const preferences = { notificaciones_correo: false }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-account' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(account), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-preferences' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(preferences), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await updateAccount({ email: 'ana@example.org', nombres: 'Ana' })
    await updateAccountPreferences({ notificaciones_correo: false })
    const accountRequest = fetchMock.mock.calls[1]?.[0] as Request
    expect(accountRequest.url).toContain('/api/v1/account')
    expect(accountRequest.method).toBe('PATCH')
    expect(accountRequest.headers.get('X-CSRF-Token')).toBe('csrf-account')
    await expect(accountRequest.clone().json()).resolves.toEqual({ nombres: 'Ana', correo: 'ana@example.org' })
    const preferencesRequest = fetchMock.mock.calls[3]?.[0] as Request
    expect(preferencesRequest.url).toContain('/api/v1/account/preferences')
    expect(preferencesRequest.method).toBe('PATCH')
    expect(preferencesRequest.headers.get('X-CSRF-Token')).toBe('csrf-preferences')
    await expect(preferencesRequest.clone().json()).resolves.toEqual({ notificaciones_correo: false })
  })

  it('uses generated account and preference operations with the public email alias', async () => {
    const account = { email: 'ana@example.org', nombres: 'Ana' }
    const preferences = { notificaciones_correo: false }
    const getSpy = vi.spyOn(apiClient, 'GET')
      .mockResolvedValueOnce({ data: preferences, response: new Response(JSON.stringify(preferences), { status: 200 }) } as never)
    const patchSpy = vi.spyOn(apiClient, 'PATCH')
      .mockResolvedValueOnce({ data: account, response: new Response(JSON.stringify(account), { status: 200 }) } as never)
      .mockResolvedValueOnce({ data: preferences, response: new Response(JSON.stringify(preferences), { status: 200 }) } as never)

    await expect(updateAccount({ email: 'ana@example.org', nombres: 'Ana' })).resolves.toEqual(account)
    await expect(getAccountPreferences()).resolves.toEqual(preferences)
    await expect(updateAccountPreferences({ notificaciones_correo: false })).resolves.toEqual(preferences)

    expect(patchSpy).toHaveBeenNthCalledWith(1, '/api/v1/account', {
      body: { nombres: 'Ana', correo: 'ana@example.org' },
    })
    expect(getSpy).toHaveBeenNthCalledWith(1, '/api/v1/account/preferences')
    expect(patchSpy).toHaveBeenNthCalledWith(2, '/api/v1/account/preferences', {
      body: { notificaciones_correo: false },
    })
  })

  it('uses generated password and MFA operations while resolving empty success responses', async () => {
    const setup = { secret: 'ABCDEFGHIJKLMNOP', otpauth_url: 'otpauth://totp/SAFE:ana', recovery_codes: [] }
    const postSpy = vi.spyOn(apiClient, 'POST')
      .mockResolvedValueOnce({ data: undefined, response: new Response(null, { status: 204 }) } as never)
      .mockResolvedValueOnce({ data: setup, response: new Response(JSON.stringify(setup), { status: 200 }) } as never)
      .mockResolvedValueOnce({ data: undefined, response: new Response(null, { status: 204 }) } as never)
    const deleteSpy = vi.spyOn(apiClient, 'DELETE').mockResolvedValue({
      data: undefined,
      response: new Response(null, { status: 204 }),
    } as never)

    await expect(changePassword('OldPassword123!', 'NewPassword123!')).resolves.toBeUndefined()
    await expect(setupMfa('CurrentPass123!')).resolves.toEqual(setup)
    await expect(enableMfa('123456')).resolves.toBeUndefined()
    await expect(disableMfa('654321', 'CurrentPass123!')).resolves.toBeUndefined()

    expect(postSpy).toHaveBeenNthCalledWith(1, '/api/v1/account/password/change', {
      body: { current_password: 'OldPassword123!', new_password: 'NewPassword123!' },
    })
    expect(postSpy).toHaveBeenNthCalledWith(2, '/api/v1/account/mfa/setup', {
      body: { password: 'CurrentPass123!' },
    })
    expect(postSpy).toHaveBeenNthCalledWith(3, '/api/v1/account/mfa/enable', {
      body: { code: '123456' },
    })
    expect(deleteSpy).toHaveBeenCalledWith('/api/v1/account/mfa', {
      body: { code: '654321', password: 'CurrentPass123!' },
    })
  })

  it('persists obligation reminder preferences and reads the server notification inbox', async () => {
    const reminder = { id: 'obligation-1', activo: true, dias_anticipacion: 5 }
    const inbox = { items: [{ id: 'notice-1', tipo: 'RECORDATORIO_TRIBUTARIO' }] }
    const read = { id: 'notice-1', leida: true, read_at: '2026-09-29T12:00:00Z' }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-reminder' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(reminder), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(inbox), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-read' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(read), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(updateCompanyObligationReminder('company-1', 'obligation-1', true, 5)).resolves.toEqual(reminder)
    await expect(getNotifications()).resolves.toEqual(inbox)
    await expect(markNotificationRead('notice-1')).resolves.toEqual(read)
    const reminderRequest = fetchMock.mock.calls[1]?.[0] as Request
    expect(new URL(reminderRequest.url).pathname)
      .toBe('/api/v1/companies/company-1/obligations/obligation-1/reminder')
    expect(reminderRequest.method).toBe('PATCH')
    expect(reminderRequest.headers.get('X-CSRF-Token')).toBe('csrf-reminder')
    await expect(reminderRequest.clone().json()).resolves.toEqual({ activo: true, dias_anticipacion: 5 })
    const notificationInboxRequest = fetchMock.mock.calls[2]?.[0] as Request
    expect(notificationInboxRequest.url).toContain('/api/v1/notifications')
    expect(notificationInboxRequest.credentials).toBe('include')
    const notificationReadRequest = fetchMock.mock.calls[4]?.[0] as Request
    expect(notificationReadRequest.url).toContain('/api/v1/notifications/notice-1/read')
    expect(notificationReadRequest.method).toBe('PATCH')
    expect(notificationReadRequest.headers.get('X-CSRF-Token')).toBe('csrf-read')
  })

  it('persists collaborator notification preferences and reads its private inbox', async () => {
    const preferences = { items: [{ categoria: 'NEW_REQUEST', correo_activo: true, frecuencia: 'INMEDIATA' }] }
    const preference = { categoria: 'NEW_REQUEST', correo_activo: false, frecuencia: 'SEMANAL' }
    const inbox = { items: [{ id: 'collaborator-notice', tipo: 'NEW_REQUEST', leida: false }] }
    const read = { id: 'collaborator-notice', leida: true, read_at: '2026-10-02T12:00:00Z' }
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(preferences), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-collaborator-pref' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(preference), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(inbox), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-collaborator-read' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(read), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getCollaboratorNotificationPreferences()).resolves.toEqual(preferences)
    await expect(updateCollaboratorNotificationPreference('NEW_REQUEST', {
      correo_activo: false,
      frecuencia: 'SEMANAL',
    })).resolves.toEqual(preference)
    await expect(getCollaboratorNotifications()).resolves.toEqual(inbox)
    await expect(markCollaboratorNotificationRead('collaborator-notice')).resolves.toEqual(read)
    const preferencesRequest = fetchMock.mock.calls[0]?.[0] as Request
    expect(preferencesRequest.url).toContain('/api/v1/collaborators/me/notification-preferences')
    expect(preferencesRequest.credentials).toBe('include')
    const preferenceUpdateRequest = fetchMock.mock.calls[2]?.[0] as Request
    expect(preferenceUpdateRequest.url).toContain('/api/v1/collaborators/me/notification-preferences/NEW_REQUEST')
    expect(preferenceUpdateRequest.method).toBe('PATCH')
    await expect(preferenceUpdateRequest.clone().json()).resolves.toEqual({
      correo_activo: false,
      frecuencia: 'SEMANAL',
    })
    const collaboratorInboxRequest = fetchMock.mock.calls[3]?.[0] as Request
    expect(collaboratorInboxRequest.url).toContain('/api/v1/collaborators/me/notifications')
    expect(collaboratorInboxRequest.credentials).toBe('include')
    const collaboratorReadRequest = fetchMock.mock.calls[5]?.[0] as Request
    expect(collaboratorReadRequest.url).toContain('/api/v1/collaborators/me/notifications/collaborator-notice/read')
    expect(collaboratorReadRequest.method).toBe('PATCH')
    expect(collaboratorReadRequest.headers.get('X-CSRF-Token')).toBe('csrf-collaborator-read')
  })

  it('reads the authenticated collaborator dashboard aggregate', async () => {
    const dashboard = {
      vista: 'MES',
      desde: '2026-10-01',
      hasta: '2026-10-15',
      anterior_desde: '2025-10-01',
      anterior_hasta: '2025-10-15',
      comparable: true,
      solicitudes_pendientes: 2,
      citas_este_mes: 1,
      servicios_completados: 3,
      calificacion_promedio: 4.5,
      cantidad_resenas: 2,
      metricas: [],
      solicitud_reciente: null,
    }
    vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: dashboard,
      response: new Response(JSON.stringify(dashboard), { status: 200 }),
    } as never)

    await expect(getMyCollaboratorDashboard()).resolves.toEqual(dashboard)
    expect(apiClient.GET).toHaveBeenCalledWith(
      '/api/v1/collaborators/me/dashboard', { params: { query: { vista: 'MES' } } },
    )
  })

  it('sends registration fields and preserves stable API errors', async () => {
    const error = { error: { code: 'EMAIL_ALREADY_REGISTERED', message: 'Este correo ya está registrado.' } }
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      error,
      response: new Response(JSON.stringify(error), { status: 409 }),
    } as never)
    const payload = {
      nombres: 'Ana',
      apellidos: 'Prueba',
      correo: 'ana@example.org',
      password: 'CorrectHorseBattery123!',
      legal_document_ids: ['doc-terms', 'doc-privacy'],
    }

    await expect(registerAccount(payload)).rejects.toMatchObject({
      name: 'ApiRequestError',
      code: 'EMAIL_ALREADY_REGISTERED',
      status: 409,
      message: 'Este correo ya está registrado.',
    })
    expect(postSpy).toHaveBeenCalledWith('/api/v1/auth/register', {
      body: payload,
    })
  })

  it('sends the verification token only in the POST body', async () => {
    const result = { email_verified: true as const }
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: result,
      response: new Response(JSON.stringify(result), { status: 200 }),
    } as never)
    await expect(verifyEmail('opaque-token-value')).resolves.toEqual({ email_verified: true })
    expect(postSpy).toHaveBeenCalledWith('/api/v1/auth/verify-email', {
      body: { token: 'opaque-token-value' },
    })
  })

  it('sends password recovery tokens only in generated POST bodies', async () => {
    const postSpy = vi.spyOn(apiClient, 'POST')
      .mockResolvedValueOnce({ data: { accepted: true }, response: new Response('{"accepted":true}', { status: 202 }) } as never)
      .mockResolvedValueOnce({ data: undefined, response: new Response(null, { status: 204 }) } as never)

    await expect(requestPasswordReset('ana@example.org')).resolves.toBeUndefined()
    await expect(resetPassword('opaque-reset-token', 'NewPassword123!')).resolves.toBeUndefined()

    expect(postSpy).toHaveBeenNthCalledWith(1, '/api/v1/auth/password/forgot', {
      body: { correo: 'ana@example.org' },
    })
    expect(postSpy).toHaveBeenNthCalledWith(2, '/api/v1/auth/password/reset', {
      body: { token: 'opaque-reset-token', password: 'NewPassword123!' },
    })
  })

  it('obtains CSRF before login and sends credentials without storing tokens', async () => {
    const session = { user: { email: 'ana@example.org', role: 'EMPRESA' } }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf_token: 'csrf-value' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(session), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(loginAccount('ana@example.org', 'CorrectHorseBattery123!', true)).resolves.toEqual(session)
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/v1/security/csrf-token', {
      credentials: 'include',
    })
    const loginRequest = fetchMock.mock.calls[1]?.[0] as Request
    expect(loginRequest.url).toContain('/api/v1/auth/login')
    expect(loginRequest.method).toBe('POST')
    expect(loginRequest.credentials).toBe('include')
    expect(loginRequest.headers.get('X-CSRF-Token')).toBe('csrf-value')
    await expect(loginRequest.clone().json()).resolves.toEqual({
      correo: 'ana@example.org', password: 'CorrectHorseBattery123!', recordarme: true,
    })
    expect(localStorage.length).toBe(0)
  })

  it('restores /me with cookies and obtains CSRF to revoke only the current session', async () => {
    const identity = { user: { email: 'ana@example.org', role: 'EMPRESA' } }
    const getSpy = vi.spyOn(apiClient, 'GET').mockResolvedValue({
      data: identity,
      response: new Response(JSON.stringify(identity), { status: 200 }),
    } as never)
    const postSpy = vi.spyOn(apiClient, 'POST').mockResolvedValue({
      data: undefined,
      response: new Response(null, { status: 204 }),
    } as never)

    await expect(getCurrentUser()).resolves.toEqual(identity)
    await expect(logoutAccount()).resolves.toBeUndefined()
    expect(getSpy).toHaveBeenCalledWith('/api/v1/auth/me')
    expect(postSpy).toHaveBeenCalledWith('/api/v1/auth/logout')
  })

  it('loads typed aggregate dashboard metrics from the admin endpoint', async () => {
    const payload = {
      totals: { active_users: 4, registered_companies: 2, active_subscriptions: 1, trial_subscriptions: 0, simulated_subscriptions: 0, validated_professionals: 3 },
      monthly: [{ month: '2025-11', registrations: 1, eligible_company_registrations: 1, paid_conversions: 0, paid_subscriptions: 0, trial_subscriptions: 0, simulated_subscriptions: 0 }],
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(getAdminDashboardMetrics()).resolves.toEqual(payload)
    const request = fetchMock.mock.calls[0]?.[0] as Request
    expect(request).toBeInstanceOf(Request)
    expect(new URL(request.url).pathname).toBe('/api/v1/admin/dashboard-metrics')
    expect(request.credentials).toBe('include')
  })
})

describe('financial records company context', () => {
  afterEach(() => setTabCompanyId(null))

  it('does not share an in-flight financial record list between companies', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([{ empresa_id: 'empresa-a' }]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ empresa_id: 'empresa-b' }]), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    setTabCompanyId('empresa-a')
    const first = getMyFinancialRecords()
    setTabCompanyId('empresa-b')
    const second = getMyFinancialRecords()

    await expect(first).resolves.toEqual([{ empresa_id: 'empresa-a' }])
    await expect(second).resolves.toEqual([{ empresa_id: 'empresa-b' }])
    const companyHeaders = fetchMock.mock.calls.map((_, index) => requestAt(fetchMock, index).headers.get('X-Empresa-Id'))
    expect(companyHeaders).toEqual(['empresa-a', 'empresa-b'])
  })
})
