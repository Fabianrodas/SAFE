import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import {
  changeAdminCommunicationState,
  createAdminCommunication,
  getAdminCommunications,
  stepUpAdminAuthorization,
  type AdminCommunication,
} from '@/api/public'
import { AdminDataProvider } from '@/portal/admin/data/AdminDataContext'
import { AdminContentScreen } from './AdminContentScreen'

vi.mock('@/api/public', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/public')>()),
  getAdminCommunications: vi.fn(),
  createAdminCommunication: vi.fn(),
  updateAdminCommunication: vi.fn(),
  changeAdminCommunicationState: vi.fn(),
  stepUpAdminAuthorization: vi.fn(),
}))

const draft: AdminCommunication = {
  id: 'com-1', titulo: 'Nuevo formulario 104', mensaje: 'El SRI publicó un formulario.', tipo: 'CAMBIO_NORMATIVO',
  audiencia: 'TODOS', estado: 'BORRADOR', destinatarios: null, published_at: null, archived_at: null,
  created_at: '2026-12-07T10:00:00Z', updated_at: '2026-12-07T10:00:00Z',
}

function renderScreen() {
  return render(<AdminDataProvider><MemoryRouter><AdminContentScreen /></MemoryRouter></AdminDataProvider>)
}

describe('AdminContentScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getAdminCommunications).mockResolvedValue([draft])
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({ permissions: [], step_up_valid_until: null })
  })

  it('crea un borrador y publica una comunicación con código de autenticación', async () => {
    const user = userEvent.setup()
    vi.mocked(createAdminCommunication).mockResolvedValue({ ...draft, id: 'com-2' })
    vi.mocked(changeAdminCommunicationState).mockResolvedValue({ ...draft, estado: 'PUBLICADA', destinatarios: 4, published_at: '2026-12-07T11:00:00Z' })
    renderScreen()
    expect(await screen.findByText('Nuevo formulario 104')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Nueva comunicación' }))
    await user.type(screen.getByLabelText('Título'), 'Mantenimiento')
    await user.type(screen.getByLabelText('Mensaje'), 'El portal se detiene el domingo.')
    await user.type(screen.getByLabelText('Código de autenticación'), '123456')
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }))
    await waitFor(() => expect(createAdminCommunication).toHaveBeenCalledWith({
      titulo: 'Mantenimiento', mensaje: 'El portal se detiene el domingo.', tipo: 'AVISO', audiencia: 'TODOS',
    }))
    expect(stepUpAdminAuthorization).toHaveBeenCalledWith('123456')

    await user.click(screen.getByRole('button', { name: 'Publicar Nuevo formulario 104' }))
    await user.type(screen.getByLabelText('Código de autenticación'), '654321')
    await user.click(screen.getByRole('button', { name: 'Publicar y enviar' }))
    await waitFor(() => expect(changeAdminCommunicationState).toHaveBeenCalledWith('com-1', 'publish'))
    expect(await screen.findByText('Comunicación publicada y enviada a su audiencia.')).toBeVisible()
  })

  it('mantiene las plantillas de correo como referencia de solo lectura', async () => {
    const user = userEvent.setup()
    renderScreen()
    await user.click(screen.getByRole('tab', { name: /Plantillas/ }))
    expect(screen.getByText(/solo lectura/i)).toBeVisible()
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument()
  })
})
