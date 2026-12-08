import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PortalDataProvider } from '@/portal/PortalDataContext'
import { ApiRequestError, getMyCollaboratorServices, createMyCollaboratorService, updateMyCollaboratorService } from '@/api/public'
import { ServiciosEditor } from './ServiciosEditor'

vi.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({ user: { userId: 'service-user', role: 'COLABORADOR', collaboratorId: 'service-owner' } }),
}))
vi.mock('@/api/public', async (original) => ({
  ...await original<typeof import('@/api/public')>(),
  getMyCollaboratorServices: vi.fn(), createMyCollaboratorService: vi.fn(), updateMyCollaboratorService: vi.fn(),
}))

const saved = {
  id: 'service-1', colaborador_id: 'service-owner', nombre: 'Servicio real', descripcion: 'Persistido en API',
  duracion_estimada_minutos: 60, tarifa_referencial: '92.25', moneda: 'USD' as const,
  modalidad: 'VIRTUAL' as const, icon_key: 'analytics' as const, activo: true,
}
const page = { items: [saved], total: 1, page: 1, page_size: 100 }
const mount = () => render(<PortalDataProvider><ServiciosEditor /></PortalDataProvider>)

describe('ServiciosEditor backend integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(window, 'PointerEvent', { configurable: true, value: MouseEvent })
    Object.defineProperty(Element.prototype, 'hasPointerCapture', { configurable: true, value: () => false })
    Object.defineProperty(Element.prototype, 'releasePointerCapture', { configurable: true, value: () => {} })
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: () => {} })
    vi.mocked(getMyCollaboratorServices).mockResolvedValue(page)
    vi.mocked(createMyCollaboratorService).mockResolvedValue(saved)
    vi.mocked(updateMyCollaboratorService).mockResolvedValue(saved)
  })

  it('loads owned backend services instead of the demo list', async () => {
    mount()
    expect(await screen.findByText('Servicio real')).toBeInTheDocument()
    expect(screen.getByText('Persistido en API')).toBeInTheDocument()
    expect(screen.queryByText('Planificación financiera')).not.toBeInTheDocument()
    expect(getMyCollaboratorServices).toHaveBeenCalled()
  })

  it('recovers a failed load and keeps a creation draft and idempotency key when saving fails', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorServices).mockRejectedValueOnce(new Error('Catálogo temporalmente caído.'))
    vi.mocked(createMyCollaboratorService).mockRejectedValueOnce(new Error('Guardar temporalmente caído.'))
    mount()
    expect(await screen.findByRole('alert')).toHaveTextContent('Catálogo temporalmente caído.')
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await screen.findByText('Servicio real')
    await user.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Servicio nuevo')
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Guardar temporalmente caído.')
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Servicio nuevo')
    expect(within(dialog).getByLabelText('Nombre')).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    await waitFor(() => expect(createMyCollaboratorService).toHaveBeenCalledTimes(2))
    const calls = vi.mocked(createMyCollaboratorService).mock.calls
    expect(calls[1]).toEqual(calls[0])
    expect(calls[0][0]).toMatchObject({ nombre: 'Servicio nuevo', tarifa_referencial: '0.00', duracion_estimada_minutos: 60 })
    expect(calls[0][1]).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('tras guardar devuelve el foco al encabezado Servicios aunque el botón de apertura ya esté habilitado', async () => {
    const user = userEvent.setup()
    mount()
    await screen.findByText('Servicio real')
    await user.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Servicio nuevo')
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    // El botón «Agregar servicio» vuelve a estar habilitado: antes el foco podía quedarse ahí.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar servicio' })).toBeEnabled())
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Servicios' })).toHaveFocus())
  })

  it('al cancelar devuelve el foco al botón que abrió el diálogo', async () => {
    const user = userEvent.setup()
    mount()
    await screen.findByText('Servicio real')
    const opener = screen.getByRole('button', { name: 'Agregar servicio' })
    await user.click(opener)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(opener).toHaveFocus())
  })

  it('rejects fractional duration and excessive or imprecise prices without API writes', async () => {
    const user = userEvent.setup()
    mount()
    await screen.findByText('Servicio real')
    await user.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Válido')
    fireEvent.change(within(dialog).getByLabelText('Duración estimada (minutos)'), { target: { value: '1.5' } })
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    expect(createMyCollaboratorService).not.toHaveBeenCalled()
    fireEvent.change(within(dialog).getByLabelText('Duración estimada (minutos)'), { target: { value: '60' } })
    for (const price of ['-1', '10000000', '1.234']) {
      fireEvent.change(within(dialog).getByLabelText('Tarifa'), { target: { value: price } })
      await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
      expect(createMyCollaboratorService).not.toHaveBeenCalled()
    }
  })

  it('keeps focus in the service name when the delayed initial focus runs', async () => {
    const user = userEvent.setup()
    mount()
    await screen.findByText('Servicio real')

    const pendingFrames: FrameRequestCallback[] = []
    const requestAnimationFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      pendingFrames.push(callback)
      return pendingFrames.length
    })
    await user.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    const nameField = within(screen.getByRole('dialog')).getByLabelText('Nombre')
    await user.click(nameField)
    await user.keyboard('Serv')

    expect(pendingFrames).toHaveLength(1)
    act(() => pendingFrames.forEach((callback) => callback(performance.now())))
    expect(nameField).toHaveFocus()
    await user.keyboard('icio nuevo')
    expect(nameField).toHaveValue('Servicio nuevo')
    requestAnimationFrame.mockRestore()
  })

  it('keeps an ambiguous creation locked when a later retry fails before writing', async () => {
    const user = userEvent.setup()
    vi.mocked(createMyCollaboratorService)
      .mockRejectedValueOnce(new ApiRequestError('Respuesta perdida', 'UNAVAILABLE', 503))
      .mockRejectedValueOnce(new ApiRequestError('Sesión vencida', 'CSRF_INVALID', 403))
    mount()
    await screen.findByText('Servicio real')
    await user.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Reintento seguro')
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Respuesta perdida')
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent('Sesión vencida'))
    expect(within(dialog).getByLabelText('Nombre')).toBeDisabled()
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    await waitFor(() => expect(createMyCollaboratorService).toHaveBeenCalledTimes(3))
    const calls = vi.mocked(createMyCollaboratorService).mock.calls
    expect(calls[1]).toEqual(calls[0])
    expect(calls[2]).toEqual(calls[0])
  })

  it('restores keyboard focus to the editor heading after a successful edit reload', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorServices).mockResolvedValueOnce(page).mockImplementation(() => new Promise(() => {}))
    mount()
    await screen.findByText('Servicio real')
    const edit = screen.getByRole('button', { name: 'Editar' })
    edit.focus()
    await user.click(edit)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Servicios' })).toHaveFocus())
  })

  it('reloads the persisted list when cancelling after an ambiguous creation failure', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorServices).mockResolvedValueOnce({ ...page, items: [], total: 0 })
      .mockResolvedValue({ ...page, items: [{ ...saved, nombre: 'Nuevo' }] })
    vi.mocked(createMyCollaboratorService).mockRejectedValueOnce(new ApiRequestError('Respuesta perdida', 'UNAVAILABLE', 503))
    mount()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar servicio' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Nuevo')
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Respuesta perdida')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('Nuevo')).toBeInTheDocument()
    expect(getMyCollaboratorServices).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('restores keyboard focus after creation while the connected add button is disabled during reload', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorServices).mockResolvedValueOnce(page).mockImplementation(() => new Promise(() => {}))
    mount()
    await screen.findByText('Servicio real')
    await user.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Servicio accesible')
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Agregar servicio' })).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Servicios' })).toHaveFocus())
  })

  it('restores focus to the editor heading when a mouse click leaves focus on the document body', async () => {
    vi.mocked(getMyCollaboratorServices).mockResolvedValueOnce({ ...page, items: [], total: 0 })
    mount()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar servicio' })).toBeEnabled())
    expect(document.activeElement).toBe(document.body)

    fireEvent.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Servicios' })).toHaveFocus())
  })

  it('reloads a lost creation when Escape arrives before the error has rendered', async () => {
    const user = userEvent.setup()
    let fail!: (error: Error) => void
    vi.mocked(getMyCollaboratorServices).mockResolvedValueOnce({ ...page, items: [], total: 0 })
      .mockResolvedValue({ ...page, items: [{ ...saved, nombre: 'Nuevo' }] })
    vi.mocked(createMyCollaboratorService).mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
    mount()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar servicio' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Nuevo')
    await user.click(within(dialog).getByRole('button', { name: 'Agregar servicio' }))
    await act(async () => {
      fail(new ApiRequestError('Respuesta perdida', 'UNAVAILABLE', 503))
      await Promise.resolve()
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    expect(await screen.findByText('Nuevo')).toBeInTheDocument()
    expect(getMyCollaboratorServices).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('deactivates and reactivates the same persisted service', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorServices).mockResolvedValueOnce(page)
      .mockResolvedValue({ ...page, items: [{ ...saved, activo: false }] })
    vi.mocked(updateMyCollaboratorService).mockResolvedValue({ ...saved, activo: false })
    mount()
    await screen.findByText('Servicio real')
    await user.click(screen.getByRole('button', { name: 'Desactivar' }))
    await waitFor(() => expect(updateMyCollaboratorService).toHaveBeenCalledWith('service-1', { activo: false }))
    await screen.findByText('Inactivo')
    vi.mocked(getMyCollaboratorServices).mockResolvedValue(page)
    vi.mocked(updateMyCollaboratorService).mockResolvedValue(saved)
    await user.click(screen.getByRole('button', { name: 'Reactivar' }))
    await waitFor(() => expect(updateMyCollaboratorService).toHaveBeenLastCalledWith('service-1', { activo: true }))
    expect(await screen.findByText('Activo')).toBeInTheDocument()
  })

  it('requires an explicit supported modality when editing a legacy mixed service', async () => {
    const user = userEvent.setup()
    vi.mocked(getMyCollaboratorServices).mockResolvedValue({ ...page, items: [{ ...saved, modalidad: 'AMBAS' }] })
    mount()
    await screen.findByText('Servicio real')
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))
    expect(updateMyCollaboratorService).not.toHaveBeenCalled()
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Selecciona una modalidad')
    await user.click(within(dialog).getByRole('combobox', { name: 'Modalidad' }))
    await user.click(screen.getByRole('option', { name: 'Virtual' }))
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(updateMyCollaboratorService).toHaveBeenCalledOnce())
    expect(vi.mocked(updateMyCollaboratorService).mock.calls[0][1]).toMatchObject({ modalidad: 'VIRTUAL' })
  })
  it('reinicia el formulario al abrirlo para crear después de editar', async () => {
    const user = userEvent.setup()
    mount()
    await screen.findByText('Servicio real')
    await user.click(screen.getByRole('button', { name: 'Editar' }))
    expect(within(screen.getByRole('dialog')).getByLabelText('Nombre')).toHaveValue('Servicio real')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'Agregar servicio' }))
    expect(within(screen.getByRole('dialog')).getByLabelText('Nombre')).toHaveValue('')
  })
})
