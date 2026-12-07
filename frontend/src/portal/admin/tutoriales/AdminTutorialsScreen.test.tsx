import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ApiRequestError } from '@/api/public'
import type { AdminTutorialCatalog, AdminTutorialDto } from '@/api/public'
import { AdminTutorialsScreen } from './AdminTutorialsScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))

const api = vi.hoisted(() => ({
  catalog: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  stepUp: vi.fn(),
}))

vi.mock('@/api/public', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/public')>()
  return {
    ...actual,
    getAdminTutorialCatalog: api.catalog,
    createAdminTutorial: api.create,
    updateAdminTutorial: api.update,
    deleteAdminTutorial: api.remove,
    stepUpAdminAuthorization: api.stepUp,
  }
})

const tutorial: AdminTutorialDto = {
  id: 'tutorial-db-1', modulo: 'TUTORIALES', modulo_nombre: 'Tutoriales',
  titulo: 'Video desde PostgreSQL', descripcion: 'Contenido real del catálogo.',
  categoria: 'Inicio', audiencia: 'TODOS', url_video: 'https://media.example.test/video.mp4',
  url_miniatura: null, duracion_segundos: 90, estado: 'BORRADOR', orden_visualizacion: 1,
  created_at: '2026-10-02T12:00:00Z', updated_at: '2026-10-02T12:00:00Z',
  published_at: null, created_by: 'admin-1', updated_by: 'admin-1',
}

const catalog: AdminTutorialCatalog = {
  modules: [{ codigo: 'TUTORIALES', nombre: 'Tutoriales', descripcion: null, activo: true }],
  tutorials: [tutorial],
  audits: [],
}

function renderScreen() {
  return render(<MemoryRouter><AdminTutorialsScreen /></MemoryRouter>)
}

describe('AdminTutorialsScreen', () => {
  beforeEach(() => {
    api.catalog.mockReset().mockResolvedValue(catalog)
    api.create.mockReset().mockResolvedValue(tutorial)
    api.update.mockReset().mockResolvedValue(tutorial)
    api.remove.mockReset().mockResolvedValue(undefined)
    api.stepUp.mockReset().mockResolvedValue({ permissions: ['ADMIN_ACCESS'], step_up_valid_until: null })
  })

  it('loads the database catalog and omits seed-only view counts', async () => {
    renderScreen()

    expect(await screen.findByText('Video desde PostgreSQL')).toBeVisible()
    expect(api.catalog).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Visualizaciones')).not.toBeInTheDocument()
    expect(screen.queryByText('Cómo registrar tu carga financiera')).not.toBeInTheDocument()
  })

  it('creates a tutorial only after step-up and reloads the persisted catalog', async () => {
    const user = userEvent.setup()
    const created = { ...tutorial, id: 'tutorial-db-2', titulo: 'Nuevo tutorial persistido' }
    api.catalog.mockResolvedValueOnce({ ...catalog, tutorials: [] })
      .mockResolvedValueOnce({ ...catalog, tutorials: [created, tutorial] })
    api.create.mockResolvedValue(created)
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Subir tutorial' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Título'), 'Nuevo tutorial persistido')
    await user.type(within(dialog).getByLabelText('Enlace HTTPS del video'), 'https://media.example.test/new.mp4')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar tutorial' }))

    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1))
    expect(api.stepUp).toHaveBeenCalledWith('123456')
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
      modulo: 'TUTORIALES', titulo: 'Nuevo tutorial persistido',
      url_video: 'https://media.example.test/new.mp4', audiencia: 'EMPRESA', estado: 'BORRADOR',
    }))
    expect(await screen.findByText('Nuevo tutorial persistido')).toBeVisible()
    expect(api.catalog).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows a recoverable load error without falling back to seed rows', async () => {
    const user = userEvent.setup()
    api.catalog.mockRejectedValueOnce(new ApiRequestError('Catálogo no disponible.', 'SERVICE_UNAVAILABLE', 503))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent('Catálogo no disponible.')
    expect(screen.queryByText('Cómo registrar tu carga financiera')).not.toBeInTheDocument()
    api.catalog.mockResolvedValueOnce(catalog)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Video desde PostgreSQL')).toBeVisible()
  })

  it('rejects non-HTTPS and blob media before calling the API', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Subir tutorial' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Título'), 'Enlace inválido')
    fireEvent.change(within(dialog).getByLabelText('Enlace HTTPS del video'), {
      target: { value: 'blob:https://media.example.test/video' },
    })
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar tutorial' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Usa un enlace HTTPS público válido.')
    expect(api.create).not.toHaveBeenCalled()
    expect(api.stepUp).not.toHaveBeenCalled()
  })
  it('rejects links the portal player would refuse, such as hosts without a public domain', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Subir tutorial' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Título'), 'Host interno')
    fireEvent.change(within(dialog).getByLabelText('Enlace HTTPS del video'), {
      target: { value: 'https://intranet/video.mp4' },
    })
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar tutorial' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Usa un enlace HTTPS público válido.')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('tells the admin how each kind of link will play in the portal', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.click(await screen.findByRole('button', { name: 'Subir tutorial' }))
    const dialog = screen.getByRole('dialog')
    const field = within(dialog).getByLabelText('Enlace HTTPS del video')

    fireEvent.change(field, { target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } })
    expect(within(dialog).getByText(/Se reproducirá con el reproductor de YouTube/)).toBeVisible()

    fireEvent.change(field, { target: { value: 'https://media.example.test/tutorial.mp4' } })
    expect(within(dialog).getByText(/Se reproducirá como archivo de video/)).toBeVisible()

    fireEvent.change(field, { target: { value: 'https://media.example.test/curso' } })
    expect(within(dialog).getByText(/no se puede reproducir dentro de SAFE/)).toBeVisible()
    expect(within(dialog).queryByText(/Enlace directo HTTPS a un video público/)).not.toBeInTheDocument()
  })

  it('carga el tutorial al editar y deja el formulario vacío al abrir uno nuevo', async () => {
    const user = userEvent.setup()
    renderScreen()

    await user.click(await screen.findByRole('button', { name: 'Editar tutorial Video desde PostgreSQL' }))
    expect(within(screen.getByRole('dialog')).getByLabelText('Título')).toHaveValue('Video desde PostgreSQL')
    await user.click(screen.getByRole('button', { name: 'Cerrar diálogo' }))

    await user.click(screen.getByRole('button', { name: 'Subir tutorial' }))
    expect(within(screen.getByRole('dialog')).getByLabelText('Título')).toHaveValue('')
  })

  it('permite guardar otra vez después de un guardado exitoso', async () => {
    const user = userEvent.setup()
    renderScreen()

    for (const titulo of ['Primero', 'Segundo']) {
      await user.click(await screen.findByRole('button', { name: 'Subir tutorial' }))
      const dialog = screen.getByRole('dialog')
      await user.type(within(dialog).getByLabelText('Título'), titulo)
      await user.type(within(dialog).getByLabelText('Enlace HTTPS del video'), 'https://media.example.test/new.mp4')
      await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
      await user.click(within(dialog).getByRole('button', { name: 'Guardar tutorial' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    }
    expect(api.create).toHaveBeenCalledTimes(2)
  })
})
