import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import {
  getCurrentUser,
  getMyCollaboratorProfile,
  getMyCollaboratorServices,
  updateMyCollaboratorProfile,
  type CollaboratorProfileDto,
} from '@/api/public'
import { AuthProvider } from '@/auth/AuthContext'
import { PortalDataProvider } from '@/portal/PortalDataContext'
import { EditarPerfilScreen } from './EditarPerfilScreen'

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getCurrentUser: vi.fn(),
  getMyCollaboratorProfile: vi.fn(),
  getMyCollaboratorServices: vi.fn(),
  updateMyCollaboratorProfile: vi.fn(),
}))

const perfil: CollaboratorProfileDto = {
  id: 'collaborator-1', nombres: 'Perfil Ada', apellidos: 'Lovelace', correo: 'ada@example.org',
  telefono: '+593999111222', pais: 'Ecuador', ciudad: 'Quito', area_especializacion: 'Finanzas',
  profesion: 'Contadora', trabajo_actual: 'Consultora', numero_licencia: null, entidad_emisora: null,
  credencial_presente: false, disponibilidad_version: 0, horarios_disponibilidad: [], especialidades: [],
  catalogo_especialidades: [], descripcion_profesional: 'Asesora a empresas pequeñas.',
  modalidad_atencion: 'VIRTUAL', pais_atencion: 'Ecuador', ciudad_atencion: 'Quito',
  zona_horaria: 'America/Guayaquil', tarifa_referencial: '92.50', anios_experiencia: 9, cv_presente: true,
  cv_visible: false, estado_disponibilidad: 'NO_DISPONIBLE',
}

async function montar() {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/app/perfil/editar']}>
      <AuthProvider>
        <PortalDataProvider>
          <EditarPerfilScreen />
        </PortalDataProvider>
      </AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'Editar perfil profesional' })
  return user
}

describe('EditarPerfilScreen: foco del guardado bloqueado', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() })
    vi.mocked(getCurrentUser).mockResolvedValue({
      user: {
        user_id: 'user-1', role: 'COLABORADOR', nombres: 'Auth Ada', apellidos: 'Lovelace',
        email: 'ada@example.org', telefono: '+593999111222', pais: 'Ecuador', ciudad: 'Quito',
        mfa_enabled: false, profile_state: 'ACTIVO', collaborator_id: 'collaborator-1',
        active_company_id: null, permissions: [],
      },
    })
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue(perfil)
    vi.mocked(getMyCollaboratorServices).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 100 })
  })

  it('lleva el foco a Información personal cuando faltan los nombres', async () => {
    const user = await montar()
    await user.clear(screen.getByLabelText('Nombres'))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(screen.getByText('No se pudo guardar. Revisa: Información personal.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Información personal' })).toHaveFocus())
    expect(updateMyCollaboratorProfile).not.toHaveBeenCalled()
  })

  it('lleva el foco a Información profesional cuando falta la profesión', async () => {
    const user = await montar()
    await user.clear(screen.getByLabelText('Profesión'))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(screen.getByText('No se pudo guardar. Revisa: Información profesional.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Información profesional' })).toHaveFocus())
    expect(updateMyCollaboratorProfile).not.toHaveBeenCalled()
  })

  it('lleva el foco a Credenciales cuando la licencia está incompleta', async () => {
    const user = await montar()
    await user.type(screen.getByLabelText('Número de licencia'), 'LIC-123')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(screen.getByText('No se pudo guardar. Revisa: Credenciales.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Credenciales' })).toHaveFocus())
  })
})
