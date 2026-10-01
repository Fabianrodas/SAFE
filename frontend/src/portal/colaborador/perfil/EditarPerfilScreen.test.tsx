import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import {
  getCurrentUser,
  getMyCollaboratorProfile,
  updateMyCollaboratorProfile,
  type CollaboratorProfileDto,
} from '@/api/public'
import { AuthProvider } from '@/auth/AuthContext'
import { PortalDataProvider } from '@/portal/PortalDataContext'
import { EditarPerfilScreen } from './EditarPerfilScreen'
import { PerfilColaboradorScreen } from './PerfilColaboradorScreen'

vi.mock('@/api/public', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/public')>()
  return {
    ...actual,
    getCurrentUser: vi.fn(),
    getMyCollaboratorProfile: vi.fn(),
    updateMyCollaboratorProfile: vi.fn(),
  }
})

const perfil: CollaboratorProfileDto = {
  id: 'collaborator-1',
  nombres: 'Perfil Ada',
  apellidos: 'Lovelace',
  correo: 'ada@example.org',
  telefono: '+593999111222',
  pais: 'Ecuador',
  ciudad: 'Quito',
  area_especializacion: 'Finanzas',
  profesion: 'Contadora',
  trabajo_actual: 'Consultora',
  descripcion_profesional: 'Asesora a empresas pequeñas.',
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

function montarPantalla() {
  return render(
    <MemoryRouter initialEntries={['/app/perfil/editar']}>
      <AuthProvider>
        <PortalDataProvider>
          <EditarPerfilScreen />
        </PortalDataProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('EditarPerfilScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    })
    vi.mocked(getCurrentUser).mockResolvedValue({
      user: {
        user_id: 'user-1',
        role: 'COLABORADOR',
        nombres: 'Auth Ada',
        apellidos: 'Lovelace',
        email: 'ada@example.org',
        telefono: '+593999111222',
        pais: 'Ecuador',
        ciudad: 'Quito',
        mfa_enabled: false,
        profile_state: 'ACTIVO',
        collaborator_id: 'collaborator-1',
        active_company_id: null,
        permissions: [],
      },
    })
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue(perfil)
    vi.mocked(updateMyCollaboratorProfile).mockImplementation(async (patch) => ({ ...perfil, ...patch }))
  })

  it('loads the persisted profile, keeps email read-only and sends edits to the backend', async () => {
    const user = userEvent.setup()
    montarPantalla()

    await waitFor(() => expect(getMyCollaboratorProfile).toHaveBeenCalledOnce())
    const nombres = await screen.findByLabelText('Nombres')
    expect(nombres).toHaveValue('Perfil Ada')
    expect(screen.getByLabelText('Correo electrónico')).toBeDisabled()
    expect(screen.getByText('Archivo privado asociado a tu postulación')).toBeInTheDocument()
    expect(screen.queryByText('CV-Lovelace.pdf')).not.toBeInTheDocument()

    await user.clear(nombres)
    await user.type(nombres, 'Ada María')
    fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))

    await waitFor(() => expect(updateMyCollaboratorProfile).toHaveBeenCalledOnce())
    expect(updateMyCollaboratorProfile).toHaveBeenCalledWith({ nombres: 'Ada María' })
    const patch = vi.mocked(updateMyCollaboratorProfile).mock.calls[0]?.[0]
    expect(patch).not.toHaveProperty('correo')
    expect(patch).not.toHaveProperty('estado')
  })

  it('keeps the form available and reports a recoverable save error', async () => {
    vi.mocked(updateMyCollaboratorProfile).mockRejectedValueOnce(new Error('No se pudo guardar el perfil.'))
    const user = userEvent.setup()
    montarPantalla()
    const nombres = await screen.findByLabelText('Nombres')
    await user.clear(nombres)
    await user.type(nombres, 'Ada María')
    fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar el perfil.')
    expect(screen.getByLabelText('Nombres')).toHaveValue('Ada María')
  })

  it('does not overwrite nullable values when an unrelated field changes', async () => {
    vi.mocked(getMyCollaboratorProfile).mockResolvedValueOnce({
      ...perfil,
      tarifa_referencial: null,
      anios_experiencia: null,
    })
    const user = userEvent.setup()
    montarPantalla()
    const nombres = await screen.findByLabelText('Nombres')
    await user.clear(nombres)
    await user.type(nombres, 'Ada María')
    fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))

    await waitFor(() => expect(updateMyCollaboratorProfile).toHaveBeenCalledOnce())
    expect(updateMyCollaboratorProfile).toHaveBeenCalledWith({ nombres: 'Ada María' })
  })

  it('rejects values outside the API bounds before sending a request', async () => {
    const user = userEvent.setup()
    montarPantalla()
    const years = await screen.findByLabelText('Años de experiencia')
    await user.clear(years)
    await user.type(years, '121')
    fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))
    expect(await screen.findByText('Ingresa un número entero de años entre 0 y 120.')).toBeInTheDocument()
    expect(updateMyCollaboratorProfile).not.toHaveBeenCalled()

    await user.clear(years)
    await user.type(years, '9')
    const rate = screen.getByLabelText('Tarifa referencial (USD/hora)')
    await user.clear(rate)
    await user.type(rate, '1.234')
    fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i }))
    expect(await screen.findByText('Ingresa una tarifa válida con hasta dos decimales.')).toBeInTheDocument()
    expect(updateMyCollaboratorProfile).not.toHaveBeenCalled()
  })

  it('shows the persisted profile on the profile page without displaying the demo collaborator', async () => {
    render(
      <MemoryRouter initialEntries={['/app/perfil']}>
        <AuthProvider>
          <PortalDataProvider>
            <PerfilColaboradorScreen />
          </PortalDataProvider>
        </AuthProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'Perfil Ada Lovelace' })).toBeInTheDocument()
    expect(screen.getAllByText('Contadora').length).toBeGreaterThan(0)
    expect(screen.queryByText('María Fernanda Luna')).not.toBeInTheDocument()
    expect(getMyCollaboratorProfile).toHaveBeenCalledOnce()
  })

  it('offers a retry when loading the persisted profile fails', async () => {
    vi.mocked(getMyCollaboratorProfile)
      .mockRejectedValueOnce(new Error('Perfil no disponible.'))
      .mockResolvedValueOnce(perfil)
    const user = userEvent.setup()
    montarPantalla()

    expect(await screen.findByRole('alert')).toHaveTextContent('Perfil no disponible.')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByLabelText('Nombres')).toHaveValue('Perfil Ada')
    expect(getMyCollaboratorProfile).toHaveBeenCalledTimes(2)
  })

  it('does not duplicate profile reads under React StrictMode', async () => {
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/app/perfil/editar']}>
          <AuthProvider>
            <PortalDataProvider>
              <EditarPerfilScreen />
            </PortalDataProvider>
          </AuthProvider>
        </MemoryRouter>
      </StrictMode>,
    )

    expect(await screen.findByLabelText('Nombres')).toHaveValue('Perfil Ada')
    expect(getMyCollaboratorProfile).toHaveBeenCalledOnce()
  })
})
