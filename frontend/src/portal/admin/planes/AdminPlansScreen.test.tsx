import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ApiRequestError } from '@/api/public'
import type { AdminPlanDto, AdminPlansCatalog, AdminRolePermissions } from '@/api/public'
import { AdminPlansScreen } from './AdminPlansScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))

const api = vi.hoisted(() => ({
  plans: vi.fn(),
  permissions: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  stepUp: vi.fn(),
}))

vi.mock('@/api/public', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/public')>()
  return {
    ...actual,
    getAdminPlans: api.plans,
    getAdminRolePermissions: api.permissions,
    createAdminPlan: api.create,
    updateAdminPlan: api.update,
    deleteAdminPlan: api.remove,
    stepUpAdminAuthorization: api.stepUp,
  }
})

const plan: AdminPlanDto = {
  id: 'plan-1', codigo: 'ANALITICA', nombre: 'Plan Analitica', descripcion: 'Plan real de API',
  precio_mensual: '39.00', moneda: 'USD', dias_prueba: 7, nivel_soporte: 'GENERAL',
  renovacion_automatica_default: true, orden_visualizacion: 4, activo: true,
  disponible_venta: false, disponible_comercialmente: false, updated_at: '2026-10-02T12:00:00Z', users: 3,
  suscripciones_protegidas: 2, current_users: 1, current_subscriptions: 1,
  trial_users: 1, trial_subscriptions: 1, scheduled_users: 1, scheduled_subscriptions: 1,
  historical_users: 0, pagos_pendientes: 0, modules: ['EMPRESAS', 'FINANZAS'],
  limits: { EMPRESAS: 2, SIMULACIONES_MENSUALES: 8, CONTACTOS_MENSUALES: 3, INFORMES_MENSUALES: 4 },
}
const catalog: AdminPlansCatalog = {
  items: [plan],
  accounts_with_plan: 3,
  modules: [
    { codigo: 'EMPRESAS', nombre: 'Empresas', descripcion: 'Gestión empresarial' },
    { codigo: 'FINANZAS', nombre: 'Finanzas', descripcion: null },
  ],
}
const rolePermissions: AdminRolePermissions = {
  roles: [{ codigo: 'EMPRESA', nombre: 'Empresa', permissions: ['EMPRESAS_READ'] }],
}

function renderScreen() {
  return render(<MemoryRouter><AdminPlansScreen /></MemoryRouter>)
}

describe('AdminPlansScreen', () => {
  beforeEach(() => {
    api.plans.mockReset().mockResolvedValue(catalog)
    api.permissions.mockReset().mockResolvedValue(rolePermissions)
    api.create.mockReset().mockResolvedValue(plan)
    api.update.mockReset().mockResolvedValue(plan)
    api.remove.mockReset().mockResolvedValue(undefined)
    api.stepUp.mockReset().mockResolvedValue({ permissions: ['ADMIN_ACCESS'], step_up_valid_until: null })
  })

  it('loads plans and permissions from the backend instead of the seed catalog', async () => {
    const user = userEvent.setup()
    renderScreen()

    expect(await screen.findByText(/Plan real de API/)).toBeVisible()
    expect(screen.getByText(/39,00/)).toBeVisible()
    expect(screen.getByText('No disponible para ventas')).toBeVisible()
    expect(screen.getAllByRole('heading', { name: 'Planes disponibles' })[0]?.closest('article')).toHaveTextContent('0')
    expect(api.plans).toHaveBeenCalledTimes(1)
    expect(api.permissions).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Plan Esencial')).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Permisos por rol' }))
    expect(await screen.findByText('EMPRESAS_READ')).toBeVisible()
    expect(screen.queryByText('empresa.crear')).not.toBeInTheDocument()
  })

  it('shows unique accounts and breaks usage into current, trial, scheduled and history states', async () => {
    const user = userEvent.setup()
    renderScreen()
    const heading = await screen.findByRole('heading', { name: 'Cuentas con suscripción' })
    const accountsKpi = heading.closest('article')
    expect(heading).toBeVisible()
    expect(accountsKpi).toHaveTextContent('3')
    await user.click(screen.getByRole('tab', { name: 'Métricas por plan' }))
    expect(screen.getByRole('columnheader', { name: 'Vigentes' })).toBeVisible()
    expect(screen.getByRole('columnheader', { name: 'Pruebas' })).toBeVisible()
    expect(screen.getByRole('columnheader', { name: 'Programadas' })).toBeVisible()
    expect(screen.getByRole('columnheader', { name: 'Historial' })).toBeVisible()
  })

  it('shows a retry action when either catalog request fails', async () => {
    api.plans.mockRejectedValueOnce(new Error('No se pudo cargar planes.'))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar planes.')
    api.plans.mockResolvedValueOnce(catalog)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText(/Plan real de API/)).toBeVisible()
  })

  it('locks contractual fields for current subscribers but allows hiding future sales', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Editar Plan Analitica' }))

    expect(await screen.findByText(/condiciones bloqueadas/i)).toBeVisible()
    expect(screen.getByLabelText('Código')).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByLabelText('Precio mensual')).toBeDisabled()
    expect(screen.getByLabelText('Disponible para nuevas ventas')).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.queryByLabelText('CONTACTOS MARKETPLACE')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Límite de empresas')).toBeDisabled()
  })

  it('requires step-up before saving and keeps the editor open if TOTP fails', async () => {
    const user = userEvent.setup()
    api.stepUp.mockRejectedValueOnce(new ApiRequestError('Código incorrecto.', 'ADMIN_STEP_UP_INVALID', 403))
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Editar Plan Analitica' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.type(screen.getByLabelText('Código de autenticación'), '000000')
    await user.click(screen.getByRole('button', { name: 'Guardar plan' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/código no es válido/i)
    expect(api.update).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Editar Plan Analitica' })).toBeVisible()
  })

  it('step-ups, saves, and reloads the plan after a successful edit', async () => {
    const user = userEvent.setup()
    api.plans
      .mockResolvedValueOnce(catalog)
      .mockResolvedValueOnce({ ...catalog, items: [{ ...plan, nombre: 'Plan actualizado', disponible_venta: true }] })
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Editar Plan Analitica' }))
    await user.clear(screen.getByLabelText('Nombre'))
    await user.type(screen.getByLabelText('Nombre'), 'Plan actualizado')
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByLabelText('Disponible para nuevas ventas'))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.type(screen.getByLabelText('Código de autenticación'), '123456')
    await user.click(screen.getByRole('button', { name: 'Guardar plan' }))

    await waitFor(() => expect(api.stepUp).toHaveBeenCalledWith('123456'))
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('plan-1', expect.objectContaining({
      codigo: 'ANALITICA', nombre: 'Plan actualizado', disponible_venta: true, limits: plan.limits,
    })))
    expect(await screen.findByText('Plan actualizado')).toBeVisible()
  })

  it('does not offer deletion while a plan has subscription or payment history', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Eliminar plan Plan Analitica' }))

    expect(await screen.findByRole('dialog', { name: 'Eliminar plan' })).toBeVisible()
    expect(screen.getByText(/historial de suscripciones o pagos/i)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Eliminar plan' })).not.toBeInTheDocument()
    expect(api.remove).not.toHaveBeenCalled()
  })

  it('creates a new plan with the four canonical limits after MFA step-up', async () => {
    const user = userEvent.setup()
    const created = { ...plan, codigo: 'NUEVO_PLAN', nombre: 'Nuevo plan', users: 0 }
    api.create.mockResolvedValueOnce(created)
    api.plans
      .mockResolvedValueOnce(catalog)
      .mockResolvedValueOnce({ ...catalog, items: [created] })
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Crear plan' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))

    expect(screen.getByLabelText('Límite de empresas')).toBeVisible()
    expect(screen.getByLabelText('Simulaciones por mes')).toBeVisible()
    expect(screen.getByLabelText('Contactos por mes')).toBeVisible()
    expect(screen.getByLabelText('Informes por mes')).toBeVisible()
    expect(screen.queryByLabelText(/CONTACTOS_MARKETPLACE/i)).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Código de autenticación'), '123456')
    await user.click(screen.getByRole('button', { name: 'Guardar plan' }))

    await waitFor(() => expect(api.stepUp).toHaveBeenCalledWith('123456'))
    await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
      codigo: 'NUEVO_PLAN', moneda: 'USD', disponible_venta: true,
      limits: { EMPRESAS: 1, SIMULACIONES_MENSUALES: 3, CONTACTOS_MENSUALES: 2, INFORMES_MENSUALES: 2 },
    })))
    expect(await screen.findByText(/Plan real de API/)).toBeVisible()
  })

  it('keeps deletion open after failed MFA and deletes only after successful step-up', async () => {
    const user = userEvent.setup()
    const unusedPlan = { ...plan, users: 0, suscripciones_protegidas: 0, pagos_pendientes: 0 }
    api.plans
      .mockResolvedValueOnce({ ...catalog, items: [unusedPlan] })
      .mockResolvedValueOnce({ ...catalog, items: [] })
    api.stepUp.mockRejectedValueOnce(new ApiRequestError('Código incorrecto.', 'ADMIN_STEP_UP_INVALID', 403))
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Eliminar plan Plan Analitica' }))
    await user.type(screen.getByLabelText('Código de autenticación'), '000000')
    await user.click(screen.getByRole('button', { name: 'Eliminar plan' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/código no es válido/i)
    expect(api.remove).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Código de autenticación'))
    await user.type(screen.getByLabelText('Código de autenticación'), '123456')
    await user.click(screen.getByRole('button', { name: 'Eliminar plan' }))
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('plan-1'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Editar Plan Analitica' })).not.toBeInTheDocument())
  })
})
