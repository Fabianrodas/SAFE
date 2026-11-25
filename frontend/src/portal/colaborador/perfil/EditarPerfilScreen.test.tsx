import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import {
  getCurrentUser,
  getMarketplaceProfessionalReviews,
  getMyCollaboratorProfile,
  getMyCollaboratorServices,
  updateMyCollaboratorProfile,
  type CollaboratorProfileDto,
} from '@/api/public'
import { AuthProvider } from '@/auth/AuthContext'
import { PortalDataProvider } from '@/portal/PortalDataContext'
import { EditarPerfilScreen } from './EditarPerfilScreen'
import { PerfilColaboradorScreen } from './PerfilColaboradorScreen'
import { TodasLasResenasScreen } from './TodasLasResenasScreen'
import { VistaPreviaPerfilScreen } from './VistaPreviaPerfilScreen'

vi.mock('@/api/public', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/public')>()
  return {
    ...actual,
    getCurrentUser: vi.fn(),
    getMarketplaceProfessionalReviews: vi.fn(),
    getMyCollaboratorProfile: vi.fn(),
    getMyCollaboratorServices: vi.fn(),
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
  numero_licencia: null,
  entidad_emisora: null,
  credencial_presente: false,
  disponibilidad_version: 0,
  horarios_disponibilidad: [],
  especialidades: [],
  catalogo_especialidades: [],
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
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    // JSDOM omite estas APIs que Radix usa en un navegador real.
    Object.defineProperty(window, 'PointerEvent', { configurable: true, value: MouseEvent })
    Object.defineProperty(Element.prototype, 'hasPointerCapture', { configurable: true, value: () => false })
    Object.defineProperty(Element.prototype, 'releasePointerCapture', { configurable: true, value: () => {} })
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
    vi.mocked(getMyCollaboratorServices).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 100 })
    vi.mocked(getMarketplaceProfessionalReviews).mockResolvedValue({
      items: [{
        id: 'review-api-1', autor_empresa: 'Café Sierra Norte', calificacion: 5,
        comentario: 'Reseña cargada desde la API', fecha: '2026-11-23',
      }], total: 1, page: 1, page_size: 24, total_pages: 1,
    })
    vi.mocked(updateMyCollaboratorProfile).mockImplementation(async (patch) => ({
      ...perfil, ...patch, especialidades: perfil.especialidades,
      horarios_disponibilidad: perfil.horarios_disponibilidad,
    }))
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

  it('edits persisted specialties and private credentials in the same save', async () => {
    const user = userEvent.setup()
    const catalog = [
      { id: '75000000-0000-4000-8000-000000000001', codigo: 'TRIBUTARIO', nombre: 'Tributario', categoria: 'Tributación' },
      { id: '75000000-0000-4000-8000-000000000006', codigo: 'FINANZAS', nombre: 'Finanzas', categoria: 'Financiero' },
    ]
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue({
      ...perfil,
      numero_licencia: null, entidad_emisora: null, credencial_presente: true,
      catalogo_especialidades: catalog,
      especialidades: [{ ...catalog[0], especialidad_id: catalog[0].id, activo_catalogo: true, es_principal: true, anios_experiencia: null }],
    })
    montarPantalla()
    const license = await screen.findByLabelText('Número de licencia')
    expect(license).toBeEnabled()
    await user.type(license, ' LIC-456 ')
    await user.click(screen.getByLabelText('Entidad emisora'))
    await user.paste(' Organismo declarado ')
    await user.click(screen.getByRole('combobox', { name: 'Agregar especialidad' }))
    await user.click(screen.getByRole('option', { name: 'Finanzas' }))
    const newRow = screen.getByText('Finanzas', { selector: 'p' }).closest('li')!
    await user.type(within(newRow).getByRole('spinbutton'), '9')
    await user.click(within(newRow).getByRole('button', { name: 'Marcar como principal' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(updateMyCollaboratorProfile).toHaveBeenCalledOnce())
    expect(vi.mocked(updateMyCollaboratorProfile).mock.calls[0][0]).toEqual({
      numero_licencia: 'LIC-456', entidad_emisora: 'Organismo declarado',
      especialidades: [
        { especialidad_id: catalog[0].id, es_principal: false, anios_experiencia: null },
        { especialidad_id: catalog[1].id, es_principal: true, anios_experiencia: 9 },
      ],
    })
  })

  it('keeps the specialty draft on server failure and retries the same atomic save', async () => {
    const user = userEvent.setup()
    const item = { id: '75000000-0000-4000-8000-000000000001', codigo: 'TRIBUTARIO', nombre: 'Tributario', categoria: 'Tributación' }
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue({
      ...perfil, numero_licencia: null, entidad_emisora: null, credencial_presente: false,
      catalogo_especialidades: [item],
      especialidades: [{ ...item, especialidad_id: item.id, activo_catalogo: true, es_principal: true, anios_experiencia: 7 }],
    })
    vi.mocked(updateMyCollaboratorProfile).mockRejectedValueOnce(new Error('Error de especialidades.'))
    montarPantalla()
    const years = await screen.findByLabelText('Años de experiencia en Tributario')
    await user.clear(years)
    await user.type(years, '8')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await screen.findByText('Error de especialidades.', { exact: false })
    expect(years).toHaveValue(8)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(updateMyCollaboratorProfile).toHaveBeenCalledTimes(2))
    expect(vi.mocked(updateMyCollaboratorProfile).mock.calls[1][0])
      .toEqual(vi.mocked(updateMyCollaboratorProfile).mock.calls[0][0])
  })

  it('creates a real weekly window with the current availability version', async () => {
    const user = userEvent.setup()
    montarPantalla()
    await screen.findByLabelText('Nombres')
    await user.click(screen.getByRole('switch', { name: 'Disponible los Lunes' }))
    await user.click(screen.getByRole('button', { name: 'Agregar bloque' }))
    expect(screen.getByLabelText('Hora de inicio, Lunes')).toHaveValue('09:00')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(updateMyCollaboratorProfile).toHaveBeenCalledOnce())
    expect(updateMyCollaboratorProfile).toHaveBeenCalledWith({
      disponibilidad_version: 0,
      horarios_disponibilidad: [{
        dia_semana: 1, hora_inicio: '09:00', hora_fin: '10:00', modalidad: 'VIRTUAL',
      }],
    })
  })

  it('preserves a legacy null modality until the collaborator edits it explicitly', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue({
      ...perfil,
      horarios_disponibilidad: [{
        id: 'legacy-window', colaborador_id: perfil.id, dia_semana: 1,
        hora_inicio: '09:00:00', hora_fin: '10:00:00', modalidad: null, activo: true,
      }],
    })
    montarPantalla()
    const name = await screen.findByLabelText('Nombres')
    expect(screen.getByRole('combobox', { name: 'Modalidad, Lunes' }))
      .toHaveTextContent('Todas las modalidades (heredado)')
    await user.clear(name)
    await user.type(name, 'Ada María')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(updateMyCollaboratorProfile).toHaveBeenCalledOnce())
    expect(updateMyCollaboratorProfile).toHaveBeenCalledWith({ nombres: 'Ada María' })
  })

  it('does not block unrelated profile edits for a legacy incompatible availability window', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue({
      ...perfil,
      horarios_disponibilidad: [{
        id: 'legacy-incompatible-window', colaborador_id: perfil.id, dia_semana: 1,
        hora_inicio: '09:00:00', hora_fin: '10:00:00', modalidad: 'PRESENCIAL', activo: true,
      }],
    })
    montarPantalla()
    const name = await screen.findByLabelText('Nombres')
    await user.clear(name)
    await user.type(name, 'Ada MarÃ­a')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(updateMyCollaboratorProfile).toHaveBeenCalledOnce())
    expect(updateMyCollaboratorProfile).toHaveBeenCalledWith({ nombres: 'Ada MarÃ­a' })
  })

  it('blocks changing the profile mode while a saved window is incompatible', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue({
      ...perfil,
      horarios_disponibilidad: [{
        id: 'saved-window', colaborador_id: perfil.id, dia_semana: 1,
        hora_inicio: '09:00:00', hora_fin: '10:00:00', modalidad: 'VIRTUAL', activo: true,
      }],
    })
    montarPantalla()
    await screen.findByLabelText('Nombres')
    await user.click(screen.getByRole('combobox', { name: 'Modalidad de atención' }))
    await user.click(screen.getByRole('option', { name: 'Presencial' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText(/No se pudo guardar\. Revisa: Disponibilidad/)).toBeInTheDocument()
    expect(updateMyCollaboratorProfile).not.toHaveBeenCalled()
  })

  it('blocks incomplete credentials and invalid specialty experience before sending', async () => {
    const user = userEvent.setup()
    const item = { id: '75000000-0000-4000-8000-000000000001', codigo: 'TRIBUTARIO', nombre: 'Tributario', categoria: 'Tributación' }
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue({
      ...perfil, numero_licencia: null, entidad_emisora: null, credencial_presente: false,
      catalogo_especialidades: [item],
      especialidades: [{ ...item, especialidad_id: item.id, activo_catalogo: true, es_principal: true, anios_experiencia: 7 }],
    })
    montarPantalla()
    const years = await screen.findByLabelText('Años de experiencia en Tributario')
    fireEvent.change(years, { target: { value: '121' } })
    await user.type(screen.getByLabelText('Número de licencia'), '123')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(updateMyCollaboratorProfile).not.toHaveBeenCalled()
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0)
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
    expect(screen.getByText('Reseña cargada desde la API')).toBeInTheDocument()
    expect(screen.queryByText('María Fernanda Luna')).not.toBeInTheDocument()
    expect(getMyCollaboratorProfile).toHaveBeenCalledOnce()
  })

  it('shows backend specialty labels in preview without exposing private credentials', async () => {
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue({
      ...perfil, numero_licencia: 'PRIVATE-LIC-123', entidad_emisora: 'PRIVATE-ISSUER',
      credencial_presente: true,
      especialidades: [{
        especialidad_id: '75000000-0000-4000-8000-000000000001', codigo: 'TRIBUTARIO',
        nombre: 'Tributario', categoria: null, activo_catalogo: true, es_principal: true, anios_experiencia: 7,
      }, {
        especialidad_id: 'retired', codigo: 'RETIRED', nombre: 'Retirada del catálogo',
        categoria: null, activo_catalogo: false, es_principal: false, anios_experiencia: 4,
      }],
    })
    render(
      <MemoryRouter><AuthProvider><PortalDataProvider><VistaPreviaPerfilScreen /></PortalDataProvider></AuthProvider></MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: 'Perfil Ada Lovelace' })).toBeInTheDocument()
    expect(screen.getByText('Tributario · Principal')).toBeInTheDocument()
    expect(screen.queryByText('Retirada del catálogo')).not.toBeInTheDocument()
    expect(screen.queryByText('PRIVATE-LIC-123')).not.toBeInTheDocument()
    expect(screen.queryByText('PRIVATE-ISSUER')).not.toBeInTheDocument()
    expect(screen.queryByText('Número de licencia')).not.toBeInTheDocument()
    expect(screen.getByText('Reseña cargada desde la API')).toBeInTheDocument()
  })

  it('muestra reseñas de la API en el listado completo del colaborador', async () => {
    render(
      <MemoryRouter initialEntries={['/app/perfil/resenas']}>
        <AuthProvider>
          <PortalDataProvider>
            <TodasLasResenasScreen />
          </PortalDataProvider>
        </AuthProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Reseña cargada desde la API')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Calificación 5.0 de 5, 1 reseñas' })).toBeInTheDocument()
  })

  it('blocks removal of the last primary and recovers by choosing the remaining specialty', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue({
      ...perfil, especialidades: [
        { especialidad_id: 'one', codigo: 'ONE', nombre: 'Principal actual', categoria: null, activo_catalogo: true, es_principal: true, anios_experiencia: 3 },
        { especialidad_id: 'two', codigo: 'TWO', nombre: 'Alternativa', categoria: null, activo_catalogo: true, es_principal: false, anios_experiencia: 5 },
      ],
    })
    montarPantalla()
    const primaryRow = (await screen.findByText('Principal actual', { selector: 'p' })).closest('li')!
    await user.click(within(primaryRow).getByRole('button', { name: 'Quitar' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(updateMyCollaboratorProfile).not.toHaveBeenCalled()
    expect(screen.getByText('Debes marcar exactamente una especialidad como principal.')).toBeInTheDocument()
    const row = screen.getByText('Alternativa', { selector: 'p' }).closest('li')!
    await user.click(within(row).getByRole('button', { name: 'Marcar como principal' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(updateMyCollaboratorProfile).toHaveBeenCalledOnce())
    expect(updateMyCollaboratorProfile).toHaveBeenCalledWith({ especialidades: [
      { especialidad_id: 'two', es_principal: true, anios_experiencia: 5 },
    ] })
  })

  it.each([
    { initial: null, next: '0', expected: 0 },
    { initial: 7, next: '', expected: null },
  ])('distinguishes unknown experience from explicit zero ($initial → $expected)', async ({ initial, next, expected }) => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorProfile).mockResolvedValue({
      ...perfil, especialidades: [{
        especialidad_id: '75000000-0000-4000-8000-000000000001', codigo: 'TRIBUTARIO',
        nombre: 'Tributario', categoria: null, activo_catalogo: true, es_principal: true, anios_experiencia: initial,
      }],
    })
    montarPantalla()
    const years = await screen.findByLabelText('Años de experiencia en Tributario')
    await user.clear(years)
    if (next) await user.type(years, next)
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(updateMyCollaboratorProfile).toHaveBeenCalledOnce())
    expect(updateMyCollaboratorProfile).toHaveBeenCalledWith({ especialidades: [{
      especialidad_id: '75000000-0000-4000-8000-000000000001', es_principal: true, anios_experiencia: expected,
    }] })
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
