import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { AuthUser } from '@/auth/AuthContext'

const auth = vi.hoisted(() => ({ user: null as AuthUser | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))

import { PlanScreen } from './PlanScreen'

describe('PlanScreen', () => {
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
