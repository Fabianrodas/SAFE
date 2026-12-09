import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { AuthUser } from '@/auth/AuthContext'

const auth = vi.hoisted(() => ({ user: null as AuthUser | null }))
const subscriptionState = vi.hoisted(() => ({
  result: { subscription: null, error: false, billingMode: 'NO_SUBSCRIPTION', reload: vi.fn() },
}))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('./useMySubscription', () => ({ useMySubscription: () => subscriptionState.result }))
vi.mock('./usePlanCatalog', () => ({ usePlanCatalog: () => ({ planes: [], loading: false, error: false }) }))
vi.mock('./useUsoDelPlan', () => ({ useUsoDelPlan: () => ({ estado: 'inactivo', reintentar: () => {} }) }))
vi.mock('@/portal/PortalDataContext', () => ({ usePortalData: () => ({
  planActivoCodigo: 'CRECIMIENTO', empresaActiva: { id: 'empresa-demo' }, registrosFinancieros: {},
  obligacionesEmpresa: {}, isReadOnlyTour: false, companyContextLoading: false,
  companyContextUnavailable: false, empresas: [],
}) }))

import { PlanScreen } from './PlanScreen'

describe('PlanScreen', () => {
  it('presenta el estado sin suscripción sin mostrar controles de renovación o tarjeta', () => {
    auth.user = { role: 'EMPRESA', nombres: 'Ana', apellidos: 'Pérez', correo: 'ana@safe.ec', telefono: '', pais: '', ciudad: '', iniciales: 'AP', mfaHabilitado: false, onboardingState: 'COMPLETADO' }
    subscriptionState.result = { subscription: null, error: false, billingMode: 'NO_SUBSCRIPTION', reload: vi.fn() }
    render(<MemoryRouter><PlanScreen /></MemoryRouter>)
    expect(screen.getByText(/todavía no tiene una suscripción/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar método de pago' })).not.toBeInTheDocument()
  })

  it('no ofrece acciones de facturación si no pudo determinar el estado del plan', () => {
    auth.user = { role: 'EMPRESA', nombres: 'Ana', apellidos: 'Pérez', correo: 'ana@safe.ec', telefono: '', pais: '', ciudad: '', iniciales: 'AP', mfaHabilitado: false, onboardingState: 'COMPLETADO' }
    subscriptionState.result = { subscription: null, error: true, billingMode: 'ERROR', reload: vi.fn() }
    render(<MemoryRouter><PlanScreen /></MemoryRouter>)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cargar el estado de tu suscripción.')
    expect(screen.queryByRole('button', { name: 'Administrar suscripción' })).not.toBeInTheDocument()
  })

  it('explica que el plan de inicio es de prueba y que incluye los módulos de Empresa', () => {
    auth.user = {
      role: 'EMPRESA', nombres: 'Ana', apellidos: 'Pérez', correo: 'ana@safe.ec', telefono: '', pais: '', ciudad: '',
      iniciales: 'AP', mfaHabilitado: false, onboardingState: 'COMPLETADO', onboardingPlanCode: 'CRECIMIENTO',
    }
    render(<MemoryRouter><PlanScreen /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Tu plan seleccionado' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Plan Crecimiento' })).toBeInTheDocument()
    expect(screen.getByText(/no hay cobros, renovaciones ni métodos de pago reales/i)).toBeInTheDocument()
    expect(screen.getByText(/todos los módulos de Empresa están habilitados/i)).toBeInTheDocument()
  })
})
