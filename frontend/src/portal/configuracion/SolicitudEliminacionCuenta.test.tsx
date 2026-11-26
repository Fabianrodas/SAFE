import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cancelAccountDeletionRequest,
  createAccountDeletionRequest,
  getAccountDeletionRequest,
  type AccountDeletionRequest,
} from '@/api/public'
import { SolicitudEliminacionCuenta } from './SolicitudEliminacionCuenta'

vi.mock('@/api/public', () => ({
  getAccountDeletionRequest: vi.fn(),
  createAccountDeletionRequest: vi.fn(),
  cancelAccountDeletionRequest: vi.fn(),
}))

const pendiente: AccountDeletionRequest = {
  id: 'req-1',
  estado: 'PENDIENTE',
  motivo: null,
  creado_en: '2026-11-08T15:00:00Z',
  resuelto_en: null,
  nota_resolucion: null,
}

describe('SolicitudEliminacionCuenta', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('sends a reviewable request only after typing ELIMINAR and keeps the session', async () => {
    vi.mocked(getAccountDeletionRequest).mockResolvedValue(null)
    vi.mocked(createAccountDeletionRequest).mockResolvedValue(pendiente)
    render(<SolicitudEliminacionCuenta />)

    const abrirSolicitud = await screen.findByRole('button', { name: 'Eliminar cuenta' })
    await waitFor(() => expect(abrirSolicitud).toBeEnabled())
    fireEvent.click(abrirSolicitud)
    const enviar = screen.getByRole('button', { name: 'Enviar solicitud' })
    expect(enviar).toBeDisabled()
    expect(screen.getByText(/Tu cuenta seguirá activa/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Motivo (opcional)'), { target: { value: 'Cierro el negocio' } })
    fireEvent.change(screen.getByLabelText('Escribe ELIMINAR'), { target: { value: 'ELIMINAR' } })
    fireEvent.click(enviar)

    await waitFor(() => expect(createAccountDeletionRequest).toHaveBeenCalledWith('Cierro el negocio'))
    expect(await screen.findByText(/está en revisión desde el 8 nov 2026/i)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Recibimos tu solicitud')
    expect(screen.getByRole('button', { name: 'Cancelar solicitud' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Eliminar cuenta' })).not.toBeInTheDocument()
  })

  it('keeps the dialog open with the server error so the user can retry', async () => {
    vi.mocked(getAccountDeletionRequest).mockResolvedValue(null)
    vi.mocked(createAccountDeletionRequest)
      .mockRejectedValueOnce(new Error('No pudimos conectar con SAFE.'))
      .mockResolvedValueOnce(pendiente)
    render(<SolicitudEliminacionCuenta />)

    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar cuenta' }))
    fireEvent.change(screen.getByLabelText('Escribe ELIMINAR'), { target: { value: 'ELIMINAR' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos conectar con SAFE.')

    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
    expect(await screen.findByRole('button', { name: 'Cancelar solicitud' })).toBeInTheDocument()
    expect(createAccountDeletionRequest).toHaveBeenCalledTimes(2)
  })

  it('alinea el contenido y las acciones del formulario a la izquierda', async () => {
    vi.mocked(getAccountDeletionRequest).mockResolvedValue(null)
    render(<SolicitudEliminacionCuenta />)

    fireEvent.click(await screen.findByRole('button', { name: 'Eliminar cuenta' }))

    const dialog = screen.getByRole('dialog', { name: 'Solicitar eliminación de cuenta' })
    expect(dialog).toHaveClass('text-left')
    expect(screen.getByRole('button', { name: 'Enviar solicitud' }).parentElement).toHaveClass('justify-start')
  })

  it('cancels a pending request', async () => {
    vi.mocked(getAccountDeletionRequest).mockResolvedValue(pendiente)
    vi.mocked(cancelAccountDeletionRequest).mockResolvedValue({
      ...pendiente,
      estado: 'CANCELADA',
      resuelto_en: '2026-11-08T16:00:00Z',
    })
    render(<SolicitudEliminacionCuenta />)

    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar solicitud' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Cancelaste la solicitud')
    expect(screen.getByRole('button', { name: 'Eliminar cuenta' })).toBeEnabled()
  })

  it('shows the rejection note and lets the user try again', async () => {
    vi.mocked(getAccountDeletionRequest).mockResolvedValue({
      ...pendiente,
      estado: 'RECHAZADA',
      resuelto_en: '2026-11-08T16:00:00Z',
      nota_resolucion: 'Retención legal vigente',
    })
    render(<SolicitudEliminacionCuenta />)

    expect(await screen.findByText(/rechazada: Retención legal vigente/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Eliminar cuenta' })).toBeEnabled()
  })

  it('recovers from a load error and stays disabled in read-only mode', async () => {
    vi.mocked(getAccountDeletionRequest)
      .mockRejectedValueOnce(new Error('Servicio no disponible'))
      .mockResolvedValueOnce(null)
    const { unmount } = render(<SolicitudEliminacionCuenta />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Servicio no disponible')
    expect(screen.getByRole('button', { name: 'Eliminar cuenta' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Eliminar cuenta' })).toBeEnabled())
    unmount()

    vi.mocked(getAccountDeletionRequest).mockResolvedValue(null)
    render(<SolicitudEliminacionCuenta deshabilitado />)
    await waitFor(() => expect(getAccountDeletionRequest).toHaveBeenCalledTimes(3))
    expect(screen.getByRole('button', { name: 'Eliminar cuenta' })).toBeDisabled()
  })

  it('simulates account deletion in Tour without reading or changing the real account', async () => {
    render(<SolicitudEliminacionCuenta modoTour />)

    const abrirSolicitud = await screen.findByRole('button', { name: 'Eliminar cuenta' })
    expect(abrirSolicitud).toBeEnabled()
    expect(getAccountDeletionRequest).not.toHaveBeenCalled()
    fireEvent.click(abrirSolicitud)
    fireEvent.change(screen.getByLabelText('Escribe ELIMINAR'), { target: { value: 'ELIMINAR' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }))

    expect(await screen.findByRole('status')).toHaveTextContent('solo se simuló en el modo Tour')
    expect(createAccountDeletionRequest).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Eliminar cuenta' })).toBeEnabled()
  })
})
