import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AdminDataProvider } from '@/portal/admin/data/AdminDataContext'
import {
  createAdminNormativeRecord,
  getAdminNormativeCatalog,
  stepUpAdminAuthorization,
} from '@/api/public'
import { AdminParametersScreen } from './AdminParametersScreen'

vi.mock('@/api/public', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/api/public')>()
  return {
    ...original,
    createAdminNormativeRecord: vi.fn(),
    getAdminNormativeCatalog: vi.fn(),
    stepUpAdminAuthorization: vi.fn(),
    updateAdminNormativeRecord: vi.fn(),
  }
})

afterEach(() => vi.resetAllMocks())

const emptyCatalog = {
  norms: [],
  obligations: [],
  rules: [],
  parameters: [],
  audits: [],
  formulas_require_expert_review: true,
  current_date: '2026-10-02',
}

function renderScreen() {
  return render(
    <AdminDataProvider>
      <MemoryRouter>
        <AdminParametersScreen />
      </MemoryRouter>
    </AdminDataProvider>,
  )
}

describe('AdminParametersScreen', () => {
  it('uses the database catalog for the tax area and never falls back to seed rows on API errors', async () => {
    vi.mocked(getAdminNormativeCatalog)
      .mockRejectedValueOnce(new Error('Servicio no disponible'))
      .mockResolvedValueOnce(emptyCatalog)
    const user = userEvent.setup()
    renderScreen()

    expect(await screen.findByText('Servicio no disponible')).toBeInTheDocument()
    expect(screen.getByText('No hay datos tributarios disponibles.')).toBeInTheDocument()
    expect(screen.queryByText('RENTA_SOCIEDADES')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(getAdminNormativeCatalog).toHaveBeenCalledTimes(2))
    expect(screen.getByText('No hay datos tributarios disponibles.')).toBeInTheDocument()
  })

  it('requires TOTP, writes an obligation through the API, and reloads the database catalog', async () => {
    const initial = {
      ...emptyCatalog,
      obligations: [{
        id: 'obligation-db-1',
        codigo: 'DB_OBLIGATION',
        nombre: 'Obligación cargada desde la base',
        categoria: 'TRIBUTARIA',
        periodicidad: 'MENSUAL',
        usa_noveno_digito: false,
        permite_monto_estimado: false,
        activo: true,
      }],
    }
    const saved = {
      id: 'obligation-db-2',
      codigo: 'ROADMAP_FRONTEND_TEST',
      nombre: 'Obligación de prueba UI',
      categoria: 'TRIBUTARIA',
      periodicidad: 'MENSUAL',
      usa_noveno_digito: true,
      permite_monto_estimado: false,
      activo: true,
    }
    vi.mocked(getAdminNormativeCatalog)
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce({ ...initial, obligations: [saved, ...initial.obligations] })
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'],
      step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(createAdminNormativeRecord).mockResolvedValue(saved)

    const user = userEvent.setup()
    renderScreen()
    expect(await screen.findByText('Obligación cargada desde la base')).toBeInTheDocument()

    const entityFilter = screen.getByRole('combobox', { name: 'Categoría' })
    await user.selectOptions(entityFilter, 'Obligaciones')
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Código'), 'ROADMAP_FRONTEND_TEST')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Obligación de prueba UI')
    await user.click(within(dialog).getByLabelText('Usa noveno dígito'))
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(createAdminNormativeRecord).toHaveBeenCalledTimes(1))
    expect(stepUpAdminAuthorization).toHaveBeenCalledWith('123456')
    expect(createAdminNormativeRecord).toHaveBeenCalledWith(
      'obligations',
      expect.objectContaining({
        codigo: 'ROADMAP_FRONTEND_TEST',
        nombre: 'Obligación de prueba UI',
      }),
    )
    expect(await screen.findByText('Obligación de prueba UI')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows validation and keeps the editor open when the server rejects a save', async () => {
    const initial = { ...emptyCatalog, obligations: [] }
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue(initial)
    vi.mocked(stepUpAdminAuthorization).mockResolvedValue({
      permissions: ['ADMIN_ACCESS'],
      step_up_valid_until: '2026-10-02T18:00:00Z',
    })
    vi.mocked(createAdminNormativeRecord).mockRejectedValue(new Error('La fecha debe ser futura'))
    const user = userEvent.setup()
    renderScreen()
    await screen.findByText('No hay datos tributarios disponibles.')
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Código'), 'ROADMAP_FAIL')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Versión inválida')
    await user.type(within(dialog).getByLabelText('Código de autenticación'), '123456')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('La fecha debe ser futura')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('resets unsaved values when the editor is closed and reopened', async () => {
    vi.mocked(getAdminNormativeCatalog).mockResolvedValue(emptyCatalog)
    const user = userEvent.setup()
    renderScreen()
    await screen.findByText('No hay datos tributarios disponibles.')

    await user.click(screen.getByRole('button', { name: 'Nuevo' }))
    let dialog = screen.getByRole('dialog')
    const code = within(dialog).getByLabelText('Código')
    await user.type(code, 'CAMBIO_SIN_GUARDAR')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Nuevo' }))

    dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Código')).toHaveValue('')
  })
})
