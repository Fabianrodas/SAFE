import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ApiRequestError, type AdminOperationalIncident, type AdminOperationsAuditPage } from '@/api/public'
import { AdminAuditScreen } from './AdminAuditScreen'

vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ preferencias: { modoGuiado: false } }),
}))

const api = vi.hoisted(() => ({
  operations: vi.fn(),
  resolve: vi.fn(),
  stepUp: vi.fn(),
}))

const excel = vi.hoisted(() => ({ download: vi.fn() }))
vi.mock('@/portal/admin/lib/exportExcel', () => ({ downloadExcel: excel.download }))

vi.mock('@/api/public', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/public')>()
  return {
    ...actual,
    getAdminOperationsAudit: api.operations,
    resolveAdminIncident: api.resolve,
    stepUpAdminAuthorization: api.stepUp,
  }
})

const incident: AdminOperationalIncident = {
  id: 'incident-1',
  codigo: 'OPS-1001',
  codigo_error: 'API-503',
  titulo: 'Fallo del servicio de prueba',
  descripcion: 'Timeout al consultar el servicio.',
  modulo: 'identity',
  estado: 'ABIERTA',
  created_at: '2026-10-02T12:00:00Z',
  updated_at: '2026-10-02T12:00:00Z',
  resolved_at: null,
  log_id: null,
}

const firstPage: AdminOperationsAuditPage = {
  incidents: [incident],
  logs: [{ id: 'log-1', usuario_id: null, correo_usuario: 'Cuenta no identificada', direccion_ip: '203.0.113.10', accion: 'AUTH_LOGIN_FAILURE', modulo: 'identity', created_at: '2026-10-02T12:01:00Z' }],
  audits: [{ id: 'audit-1', usuario_id: 'admin-1', tabla_afectada: 'usuario', registro_id: 'user-1', accion: 'UPDATE', valores_anteriores: { access_token: '***' }, valores_nuevos: { access_token: '***' }, created_at: '2026-10-02T12:02:00Z' }],
  has_more: { incidents: false, logs: true, audits: false },
  totals: { incidents: 1, logs: 2, audits: 1, incident_states: { ABIERTA: 1, REVISADA: 0, RESUELTA: 0 } },
  total: 1,
  next_cursor: null,
  filter_options: {
    incidents: { status: ['ABIERTA'], secondary: ['identity'] },
    logs: { status: ['AUTH_LOGIN_FAILURE', 'AUTH_LOGIN_SUCCESS'], secondary: ['identity'] },
    audits: { status: ['UPDATE'], secondary: ['usuario'] },
  },
}

const olderPage: AdminOperationsAuditPage = {
  incidents: [],
  logs: [
    { id: 'log-1', usuario_id: null, correo_usuario: 'Cuenta no identificada', direccion_ip: '203.0.113.10', accion: 'AUTH_LOGIN_FAILURE', modulo: 'identity', created_at: '2026-10-02T12:01:00Z' },
    { id: 'log-2', usuario_id: 'user-1', correo_usuario: 'ada@example.com', direccion_ip: '203.0.113.11', accion: 'AUTH_LOGIN_SUCCESS', modulo: 'identity', created_at: '2026-10-01T12:01:00Z' },
  ],
  audits: [],
  has_more: { incidents: false, logs: false, audits: false },
  totals: { incidents: 1, logs: 2, audits: 1, incident_states: { ABIERTA: 1, REVISADA: 0, RESUELTA: 0 } },
  total: 2,
  next_cursor: null,
  filter_options: firstPage.filter_options,
}

function renderScreen() {
  return render(<MemoryRouter><AdminAuditScreen /></MemoryRouter>)
}

describe('AdminAuditScreen', () => {
  beforeEach(() => {
    api.operations.mockReset().mockImplementation((offset: number, tab: string) => {
      if (tab === 'logs') return Promise.resolve(offset === 0 ? { ...firstPage, incidents: [], audits: [], total: 2 } : olderPage)
      if (tab === 'audits') return Promise.resolve({ ...firstPage, incidents: [], logs: [], total: 1 })
      return Promise.resolve({ ...firstPage, logs: [], audits: [], total: 1 })
    })
    api.resolve.mockReset().mockResolvedValue({ ...incident, estado: 'RESUELTA' })
    api.stepUp.mockReset().mockResolvedValue({ permissions: ['ADMIN_ACCESS'], step_up_valid_until: '2026-10-02T13:00:00Z' })
  })

  it('loads persisted operations, pages older rows, and resolves an incident after TOTP', async () => {
    const user = userEvent.setup()
    let olderPageAttempts = 0
    api.operations.mockImplementation((_offset: number, tab: string, _filters: unknown, cursor?: string) => {
      if (tab === 'logs' && !cursor) return Promise.resolve({ ...firstPage, incidents: [], audits: [], total: 2, next_cursor: 'logs-page-2' })
      if (tab === 'logs' && cursor === 'logs-page-2') {
        olderPageAttempts += 1
        return olderPageAttempts === 1
          ? Promise.reject(new ApiRequestError('No se pudo cargar esta página.', 'SERVICE_UNAVAILABLE', 503))
          : Promise.resolve(olderPage)
      }
      if (tab === 'audits') return Promise.resolve({ ...firstPage, incidents: [], logs: [], total: 1 })
      return Promise.resolve({ ...firstPage, logs: [], audits: [], incidents: [incident], total: 1 })
    })
    renderScreen()

    expect(await screen.findByText('Fallo del servicio de prueba')).toBeVisible()
    expect(screen.queryByText('Incidencias críticas')).not.toBeInTheDocument()
    expect(screen.queryByText('Intentos fallidos consecutivos')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Actividad reciente/ }))
    const logTable = screen.getByRole('table', { name: 'Actividad reciente' })
    expect(await within(logTable).findByText('Inicio de sesión fallido')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Cargar registros anteriores' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar esta página.')
    expect(within(logTable).getAllByText('Inicio de sesión fallido')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await within(logTable).findByText('Inicio de sesión')).toBeVisible()
    expect(within(logTable).getAllByText('Inicio de sesión fallido')).toHaveLength(1)
    expect(api.operations).toHaveBeenCalledWith(0, 'logs', expect.any(Object), 'logs-page-2')

    await user.click(screen.getByRole('tab', { name: /Incidencias/ }))
    await user.click(screen.getByRole('button', { name: 'Ver incidencia OPS-1001' }))
    const drawer = screen.getByRole('dialog')
    expect(within(drawer).queryByText('Prioridad')).not.toBeInTheDocument()
    await waitFor(() => expect(within(drawer).getByRole('heading', { name: 'OPS-1001' })).toHaveFocus())
    await user.type(within(drawer).getByRole('textbox', { name: 'Código de autenticación' }), '123456')
    await user.click(within(drawer).getByRole('button', { name: 'Marcar como resuelta' }))

    await waitFor(() => expect(api.resolve).toHaveBeenCalledWith('incident-1'))
    expect(api.stepUp).toHaveBeenCalledWith('123456')
    expect(api.operations).toHaveBeenLastCalledWith(0, 'incidents', expect.any(Object), null)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows a recoverable API error without seed fallback', async () => {
    const user = userEvent.setup()
    api.operations.mockRejectedValueOnce(new ApiRequestError('Historial no disponible.', 'SERVICE_UNAVAILABLE', 503))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent('Historial no disponible.')
    expect(screen.queryByText('Usuario no puede iniciar sesión')).not.toBeInTheDocument()
    api.operations.mockResolvedValueOnce({ ...firstPage, incidents: [], logs: [], audits: [], total: 0 })
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('No hay incidencias registradas')).toBeVisible()
  })

  it('opens the complete redacted before-and-after audit detail', async () => {
    const user = userEvent.setup()
    api.operations.mockImplementation((_, tab: string) => Promise.resolve(tab === 'audits'
      ? {
        ...firstPage,
        incidents: [],
        logs: [],
        audits: [{
          ...firstPage.audits[0]!,
          valores_anteriores: { correo: 'antes@example.test', access_token: '***' },
          valores_nuevos: { correo: 'despues@example.test', access_token: '***' },
        }],
        total: 1,
      }
      : { ...firstPage, incidents: [], logs: [], audits: [], total: 1 }))
    renderScreen()

    await user.click(await screen.findByRole('tab', { name: /Auditoría/ }))
    await user.click(await screen.findByRole('button', { name: 'Ver cambio de Usuario' }))

    const drawer = screen.getByRole('dialog')
    expect(within(drawer).getByText('antes@example.test')).toBeVisible()
    expect(within(drawer).getByText('despues@example.test')).toBeVisible()
    expect(within(drawer).getAllByText('***')).toHaveLength(2)
    expect(within(drawer).queryByText(/credential-secret/)).not.toBeInTheDocument()
  })

  it('exports every filtered row by following the server cursor', async () => {
    const user = userEvent.setup()
    const second = { ...incident, id: 'incident-2', codigo: 'OPS-1002', titulo: 'Segunda incidencia' }
    api.operations.mockImplementation((_offset: number, tab: string, _filters: unknown, cursor?: string) => {
      if (tab !== 'incidents') return Promise.resolve({ ...firstPage, incidents: [], logs: [], audits: [], total: 0 })
      return Promise.resolve(cursor === 'incidents-page-2'
        ? { ...firstPage, incidents: [second], logs: [], audits: [], total: 2, next_cursor: null, has_more: { ...firstPage.has_more, incidents: false } }
        : { ...firstPage, incidents: [incident], logs: [], audits: [], total: 2, next_cursor: 'incidents-page-2', has_more: { ...firstPage.has_more, incidents: true } })
    })
    renderScreen()
    expect(await screen.findByText('Fallo del servicio de prueba')).toBeVisible()

    await user.click(screen.getByRole('button', { name: /Exportar Excel/ }))

    await waitFor(() => expect(excel.download).toHaveBeenCalledOnce())
    const rows = excel.download.mock.calls[0]![2] as unknown[][]
    expect(rows.map((row) => row[0])).toEqual(['OPS-1001', 'OPS-1002'])
    expect(api.operations).toHaveBeenCalledWith(0, 'incidents', expect.any(Object), 'incidents-page-2')
  })

  it('keeps the filters mounted and focused while a filtered page reloads', async () => {
    const user = userEvent.setup()
    renderScreen()
    expect(await screen.findByText('Fallo del servicio de prueba')).toBeVisible()
    api.operations.mockImplementation(() => new Promise(() => undefined))

    const search = screen.getByPlaceholderText('Buscar')
    await user.click(search)
    await user.type(search, 'OPS')

    expect(screen.getByPlaceholderText('Buscar')).toHaveFocus()
    expect(screen.getByPlaceholderText('Buscar')).toHaveValue('OPS')
    expect(screen.getByRole('tab', { name: /Incidencias/ })).toBeVisible()
  })

  it('keeps the filters usable after a failed load so they can be corrected', async () => {
    const user = userEvent.setup()
    api.operations.mockRejectedValueOnce(new ApiRequestError('Historial no disponible.', 'SERVICE_UNAVAILABLE', 503))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent('Historial no disponible.')
    const search = screen.getByPlaceholderText('Buscar')
    expect(search).toBeVisible()
    await user.type(search, 'OPS')
    expect(await screen.findByText('Fallo del servicio de prueba')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('validates the date range and search length before asking the server', async () => {
    const user = userEvent.setup()
    renderScreen()
    expect(await screen.findByText('Fallo del servicio de prueba')).toBeVisible()
    api.operations.mockClear()

    await user.type(screen.getByLabelText('Desde'), '2026-10-10')
    await user.type(screen.getByLabelText('Hasta'), '2026-10-01')

    expect(await screen.findByText('La fecha inicial no puede ser posterior a la final.')).toBeVisible()
    expect(api.operations).not.toHaveBeenCalledWith(0, 'incidents', expect.objectContaining({ date_from: '2026-10-10', date_to: '2026-10-01' }), null)
    expect(screen.getByLabelText('Desde')).toBeVisible()
    expect(screen.getByPlaceholderText('Buscar')).toHaveAttribute('maxLength', '200')
  })

  it('does not show zero open incidents when the history could not be loaded', async () => {
    api.operations.mockRejectedValue(new ApiRequestError('Historial no disponible.', 'SERVICE_UNAVAILABLE', 503))
    renderScreen()

    expect(await screen.findByRole('alert')).toHaveTextContent('Historial no disponible.')
    const openCard = screen.getByRole('heading', { name: 'Incidencias abiertas' }).closest('article')!
    expect(within(openCard).getByText('—')).toBeVisible()
    expect(within(openCard).queryByText('0')).not.toBeInTheDocument()
    expect(screen.queryByText(/resultados para estos filtros/)).not.toBeInTheDocument()
  })

  it('tells apart a failed older page from a complete failure and keeps the loaded rows', async () => {
    const user = userEvent.setup()
    api.operations.mockImplementation((_offset: number, tab: string, _filters: unknown, cursor?: string) => {
      if (tab === 'logs' && cursor) return Promise.reject(new ApiRequestError('Servicio no disponible.', 'SERVICE_UNAVAILABLE', 503))
      if (tab === 'logs') return Promise.resolve({ ...firstPage, incidents: [], audits: [], total: 2, next_cursor: 'logs-page-2' })
      return Promise.resolve({ ...firstPage, logs: [], audits: [], total: 1 })
    })
    renderScreen()
    await user.click(await screen.findByRole('tab', { name: /Actividad reciente/ }))
    const logTable = screen.getByRole('table', { name: 'Actividad reciente' })
    expect(await within(logTable).findByText('Inicio de sesión fallido')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Cargar registros anteriores' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('No se pudieron cargar los registros anteriores')
    expect(alert).toHaveTextContent('Los registros ya cargados siguen visibles.')
    expect(within(logTable).getByText('Inicio de sesión fallido')).toBeVisible()
  })
})
