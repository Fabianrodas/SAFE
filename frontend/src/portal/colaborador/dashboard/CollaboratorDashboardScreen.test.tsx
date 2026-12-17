import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CollaboratorDashboardScreen } from './CollaboratorDashboardScreen'

const mocks = vi.hoisted(() => ({
  user: { userId: 'collaborator-a', role: 'COLABORADOR', nombres: 'Ana María', apellidos: 'Paz' },
  profile: {
    profile: { horarios_disponibilidad: [], zona_horaria: 'America/Guayaquil' },
    isLoading: false,
    error: null as string | null,
    sinPerfil: false,
    reload: vi.fn(),
  },
  dashboard: {
    dashboard: null as Record<string, unknown> | null,
    isLoading: false,
    error: null as string | null,
    sinPerfil: false,
    reload: vi.fn(),
  },
}))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('@/portal/colaborador/perfil/use-own-collaborator-profile', () => ({
  useOwnCollaboratorProfile: () => mocks.profile,
}))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))
vi.mock('./use-own-collaborator-dashboard', () => ({
  useOwnCollaboratorDashboard: () => mocks.dashboard,
}))

// Los KpiTile animan sus números al entrar en pantalla; jsdom no trae IntersectionObserver.
class ObservadorFalso {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return [] }
}
vi.stubGlobal('IntersectionObserver', ObservadorFalso)

function renderDashboard() {
  return render(<MemoryRouter><CollaboratorDashboardScreen /></MemoryRouter>)
}

describe('collaborator dashboard backend integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.profile.profile = { horarios_disponibilidad: [], zona_horaria: 'America/Guayaquil' }
    mocks.profile.isLoading = false
    mocks.profile.error = null
    mocks.dashboard.dashboard = {
      vista: 'MES',
      desde: '2026-10-01',
      hasta: '2026-10-15',
      anterior_desde: '2025-10-01',
      anterior_hasta: '2025-10-15',
      comparable: true,
      solicitudes_pendientes: 2,
      citas_este_mes: 3,
      servicios_completados: 9,
      calificacion_promedio: 4.6,
      cantidad_resenas: 5,
      solicitud_reciente: {
        empresa_nombre: 'Empresa desde el servidor',
        servicio_nombre: 'Servicio desde el servidor',
        fecha_preferida: '2026-10-20',
        hora_preferida: '09:30:00',
        created_at: '2026-10-02T12:00:00Z',
      },
      metricas: [
        {
          clave: 'SERVICIOS', titulo: 'Servicios completados', unidad: '',
          serie: [{ semana: 1, valor: 2 }], total_actual: 2,
          total_anterior: 1, variacion: 100, menor_es_mejor: false,
        },
      ],
    }
    mocks.dashboard.isLoading = false
    mocks.dashboard.error = null
    mocks.profile.sinPerfil = false
    mocks.dashboard.sinPerfil = false
  })

  it('renders the server-owned KPIs, recent request and performance metrics', () => {
    renderDashboard()

    expect(screen.getByText('Solicitudes pendientes')).toBeInTheDocument()
    expect(screen.getByText('Citas este mes')).toBeInTheDocument()
    expect(screen.getByText('Servicio desde el servidor')).toBeInTheDocument()
    expect(screen.getByText('Empresa desde el servidor')).toBeInTheDocument()
    expect(screen.getByText('de 5 · 5 reseñas')).toBeInTheDocument()
    expect(screen.getByText('2', { selector: 'td' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Servicios completados' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Tienes 2 solicitudes esperando tu respuesta.')).toBeInTheDocument()
    expect(screen.queryByText('No tienes solicitudes nuevas.')).not.toBeInTheDocument()
  })

  it('formats the recent request date in the collaborator timezone', () => {
    mocks.dashboard.dashboard!.solicitud_reciente = {
      empresa_nombre: 'Empresa desde el servidor',
      servicio_nombre: 'Servicio desde el servidor',
      fecha_preferida: '2026-10-04',
      hora_preferida: '09:30:00',
      created_at: '2026-10-02T02:30:00Z',
    }

    renderDashboard()

    expect(screen.getByText('1 oct 2026')).toBeInTheDocument()
  })

  it('shows a recoverable dashboard error and retries without reverting to demo values', () => {
    mocks.dashboard.dashboard = null
    mocks.dashboard.error = 'Dashboard temporalmente no disponible.'
    renderDashboard()

    expect(screen.getByRole('alert')).toHaveTextContent('Dashboard temporalmente no disponible.')
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument()
    expect(screen.queryByText('Empresa desde el servidor')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(mocks.dashboard.reload).toHaveBeenCalledOnce()
  })
  it('sin perfil muestra la guía de postulación en lugar de KPIs y errores', () => {
    mocks.dashboard.dashboard = null
    mocks.dashboard.error = 'El perfil de colaborador no está disponible para esta cuenta.'
    mocks.dashboard.sinPerfil = true
    mocks.profile.profile = null as never
    mocks.profile.error = 'El perfil de colaborador no está disponible para esta cuenta.'
    mocks.profile.sinPerfil = true
    renderDashboard()

    expect(screen.getByRole('heading', { level: 1, name: 'Hola, Ana' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tu perfil profesional aún no está activo' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a mi postulación' })).toHaveAttribute('href', '/postulacion')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Administrar disponibilidad' })).not.toBeInTheDocument()
  })
})
