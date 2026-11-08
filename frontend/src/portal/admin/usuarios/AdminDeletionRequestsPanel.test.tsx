import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { ApiRequestError, type AdminDeletionRequest, type AdminDeletionRequestsPage } from '@/api/public'
import { AdminDeletionRequestsPanel } from './AdminDeletionRequestsPanel'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  resolve: vi.fn(),
  stepUp: vi.fn(),
}))

vi.mock('@/api/public', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/public')>()
  return {
    ...actual,
    getAdminDeletionRequests: api.list,
    resolveAdminDeletionRequest: api.resolve,
    stepUpAdminAuthorization: api.stepUp,
  }
})

const request: AdminDeletionRequest = {
  id: 'req-1',
  estado: 'PENDIENTE',
  motivo: 'Cierre del negocio',
  creado_en: '2026-11-08T15:00:00Z',
  resuelto_en: null,
  nota_resolucion: null,
  usuario: {
    id: 'user-1', nombres: 'Ada', apellidos: 'Lovelace', correo: 'ada@example.org',
    rol: 'EMPRESA', estado: 'ACTIVO',
  },
}

function page(items: AdminDeletionRequest[]): AdminDeletionRequestsPage {
  return { items, total: items.length, page: 1, page_size: 10, total_pages: 1 }
}

async function openAttend() {
  render(<AdminDeletionRequestsPanel />)
  const row = (await screen.findByText('ada@example.org')).closest('tr') as HTMLElement
  fireEvent.click(within(row).getByRole('button', { name: 'Atender' }))
}

describe('AdminDeletionRequestsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.list.mockResolvedValue(page([request]))
    api.stepUp.mockResolvedValue({ permissions: ['ADMIN_ACCESS'], step_up_valid_until: null })
  })

  it('lists pending requests by default and shows the reason', async () => {
    render(<AdminDeletionRequestsPanel />)
    expect(await screen.findByText('Cierre del negocio')).toBeInTheDocument()
    expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ state: 'PENDIENTE', page: 1 }))
  })

  it('requires a note and MFA code, steps up and then resolves', async () => {
    api.resolve.mockResolvedValue({ ...request, estado: 'ATENDIDA' })
    await openAttend()

    const confirm = screen.getByRole('button', { name: 'Atender e inactivar' })
    expect(screen.getByRole('note')).toHaveTextContent('INACTIVO')
    expect(confirm).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Código de autenticación'), { target: { value: '123456' } })
    expect(confirm).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Nota de resolución'), { target: { value: '  Verificado  ' } })
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)

    await waitFor(() => expect(api.resolve).toHaveBeenCalledWith('req-1', 'ATENDIDA', 'Verificado'))
    expect(api.stepUp).toHaveBeenCalledWith('123456')
    expect(api.stepUp.mock.invocationCallOrder[0]).toBeLessThan(api.resolve.mock.invocationCallOrder[0])
    expect(await screen.findByRole('status')).toHaveTextContent('sus datos se conservan')
    expect(api.list).toHaveBeenCalledTimes(2)
  })

  it('keeps the dialog open with a recoverable step-up error', async () => {
    api.stepUp.mockRejectedValueOnce(new ApiRequestError('Código inválido', 'ADMIN_STEP_UP_INVALID', 403))
    await openAttend()
    fireEvent.change(screen.getByLabelText('Nota de resolución'), { target: { value: 'Verificado' } })
    fireEvent.change(screen.getByLabelText('Código de autenticación'), { target: { value: '000000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Atender e inactivar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El código no es válido o ya venció')
    expect(api.resolve).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Atender e inactivar' })).toBeEnabled()
  })

  it('offers a retry when the list fails to load', async () => {
    api.list.mockRejectedValueOnce(new Error('Servicio no disponible')).mockResolvedValueOnce(page([]))
    render(<AdminDeletionRequestsPanel />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Servicio no disponible')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('No hay solicitudes para mostrar')).toBeInTheDocument()
  })
})
