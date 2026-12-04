import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  changePassword,
  getAccountPreferences,
  setupMfa,
  updateAccountPreferences,
} from '@/api/public'
import { ConfiguracionScreen } from './ConfiguracionScreen'

const mocks = vi.hoisted(() => ({
  updatePreference: vi.fn(),
  tour: true,
  guided: false,
  preferences: null as Record<string, boolean | string> | null,
  listeners: new Set<() => void>(),
}))

vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      userId: 'tour-user', role: 'EMPRESA', nombres: 'Ana', apellidos: 'Demo',
      correo: 'ana@example.ec', telefono: '', pais: 'Ecuador', ciudad: 'Quito',
      iniciales: 'AD', mfaHabilitado: false,
    },
    logout: vi.fn(),
    updateUser: vi.fn(),
    toggleMfa: vi.fn(),
  }),
}))

vi.mock('@/portal/PortalDataContext', async () => {
  const { useSyncExternalStore } = await import('react')
  const subscribe = (listener: () => void) => {
    mocks.listeners.add(listener)
    return () => mocks.listeners.delete(listener)
  }
  const snapshot = () => mocks.preferences!
  return {
    usePortalData: () => {
      const preferencias = useSyncExternalStore(subscribe, snapshot, snapshot)
      return {
        isReadOnlyTour: mocks.tour,
        empresaActiva: { id: 'tour-company', nombre: 'Empresa de muestra' },
        preferencias,
        actualizarPreferencia: (key: string, value: boolean | string) => {
          mocks.updatePreference(key, value)
          mocks.preferences = { ...mocks.preferences!, [key]: value }
          mocks.listeners.forEach((listener) => listener())
          if (key === 'modoGuiado') mocks.guided = Boolean(value)
        },
      }
    },
  }
})

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  changePassword: vi.fn(),
  getAccountPreferences: vi.fn(),
  setupMfa: vi.fn(),
  updateAccountPreferences: vi.fn(),
}))

function renderScreen() {
  return render(<MemoryRouter><ConfiguracionScreen /></MemoryRouter>)
}

describe('ConfiguracionScreen en modo Tour', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.tour = true
    mocks.guided = false
    mocks.preferences = {
      notificacionesInternas: true,
      notificacionesCorreo: true,
      recordatoriosTributarios: true,
      notificacionesContacto: true,
      notificacionesSuscripcion: true,
      frecuenciaResumen: 'SEMANAL',
      modoGuiado: false,
    }
    vi.mocked(getAccountPreferences).mockResolvedValue({
      notificaciones_internas: true,
      notificaciones_correo: true,
      recordatorios_tributarios: true,
      notificaciones_contacto: true,
      notificaciones_suscripcion: true,
      frecuencia_resumen: 'SEMANAL',
      modo_guiado: false,
    })
  })

  it('permite activar el modo guiado localmente sin guardar preferencias reales', () => {
    renderScreen()

    fireEvent.click(screen.getByRole('switch', { name: 'Modo guiado' }))

    expect(mocks.updatePreference).toHaveBeenCalledWith('modoGuiado', true)
    expect(screen.getByRole('button', { name: 'Ayuda: Modo guiado' })).toBeInTheDocument()
    expect(getAccountPreferences).not.toHaveBeenCalled()
    expect(updateAccountPreferences).not.toHaveBeenCalled()
  })

  it('no vuelve a consultar las preferencias al cambiar un valor local y conserva el cambio enviado', async () => {
    mocks.tour = false
    renderScreen()
    const guidedMode = await screen.findByRole('switch', { name: 'Modo guiado' })
    await waitFor(() => expect(getAccountPreferences).toHaveBeenCalledOnce())

    fireEvent.click(guidedMode)

    await waitFor(() => expect(updateAccountPreferences).toHaveBeenCalledWith({ modo_guiado: true }))
    await waitFor(() => expect(guidedMode).toHaveAttribute('aria-checked', 'true'))
    expect(getAccountPreferences).toHaveBeenCalledOnce()
  })

  it('avisa que las notificaciones no están disponibles y conserva su estado', () => {
    renderScreen()
    const notificaciones = screen.getByRole('switch', { name: 'Notificaciones internas' })

    fireEvent.click(notificaciones)

    expect(screen.getByText('No disponible en modo Tour.')).toBeInTheDocument()
    expect(notificaciones).toHaveAttribute('aria-checked', 'true')
    expect(updateAccountPreferences).not.toHaveBeenCalled()
  })

  it('no ejecuta cambios reales de contraseña ni inicia una configuración MFA real', () => {
    renderScreen()
    fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'DemoSAFE2026!' } })
    fireEvent.change(screen.getByLabelText('Contraseña nueva'), { target: { value: 'NuevaDemoSAFE2026!' } })
    fireEvent.change(screen.getByLabelText('Confirma contraseña nueva'), { target: { value: 'NuevaDemoSAFE2026!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))

    fireEvent.change(screen.getByLabelText('Confirma tu contraseña actual'), { target: { value: 'DemoSAFE2026!' } })
    fireEvent.click(screen.getByRole('button', { name: 'Configurar 2FA' }))

    expect(changePassword).not.toHaveBeenCalled()
    expect(setupMfa).not.toHaveBeenCalled()
  })
})
