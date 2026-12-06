import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCollaboratorNotifications,
  getNotifications,
  markCollaboratorNotificationRead,
  markNotificationRead,
  processTaxReminders,
} from '@/api/public'
import { useNotificationItems } from './useTopbarItems'

const auth = vi.hoisted(() => ({ user: { userId: 'collaborator-a', role: 'COLABORADOR' } as { userId: string; role: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
const portal = vi.hoisted(() => ({
  serverOwnedCompanyIds: new Set<string>(),
  empresaActivaId: 'company-1',
  setEmpresaActiva: vi.fn(async (_id: string) => undefined),
}))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => portal,
}))
vi.mock('@/api/public', () => ({
  getCollaboratorNotifications: vi.fn(),
  markCollaboratorNotificationRead: vi.fn(),
  getNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  processTaxReminders: vi.fn(),
}))

const item = {
  id: 'notice-a', tipo: 'NEW_REQUEST', titulo: 'Nueva solicitud', mensaje: 'Revisa tu bandeja.',
  prioridad: 'ALTA', leida: false, enlace_destino: '/app/solicitudes',
  created_at: '2026-10-02T12:00:00Z',
}

function CollaboratorFeeds() {
  const topbar = useNotificationItems()
  const history = useNotificationItems(true)
  return (
    <>
      <span data-testid="topbar-notification-tone">{topbar.items[0]?.tono}</span>
      <button type="button" onClick={() => void history.items[0]?.onSelect?.()}>
        Mark read from history
      </button>
    </>
  )
}

describe('collaborator notification feed', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.user = { userId: 'collaborator-a', role: 'COLABORADOR' }
    vi.mocked(getCollaboratorNotifications).mockResolvedValue({ items: [item] })
    vi.mocked(markCollaboratorNotificationRead).mockResolvedValue({
      id: item.id, leida: true, read_at: '2026-10-02T12:01:00Z',
    })
  })

  it('loads the private server inbox and persists read state on selection', async () => {
    const { result } = renderHook(() => useNotificationItems())
    await waitFor(() => expect(result.current.items).toHaveLength(1))
    expect(getCollaboratorNotifications).toHaveBeenCalledOnce()
    expect(result.current.items[0]?.tono).toBe('atencion')

    await act(async () => result.current.items[0]?.onSelect?.())
    expect(markCollaboratorNotificationRead).toHaveBeenCalledWith('notice-a')
    expect(result.current.items[0]?.tono).toBe('neutro')
  })

  it('does not show another role or its seed notifications the collaborator feed', () => {
    auth.user = { userId: 'company-a', role: 'EMPRESA' }
    const { result } = renderHook(() => useNotificationItems())
    expect(result.current.items.some((notice) => notice.id === 'notice-a')).toBe(false)
    expect(getCollaboratorNotifications).not.toHaveBeenCalled()
  })

  it('synchronizes a read action from the history feed back to the topbar feed', async () => {
    render(<CollaboratorFeeds />)
    await waitFor(() => expect(getCollaboratorNotifications).toHaveBeenCalledTimes(2))
    await waitFor(() => {
      expect(screen.getByTestId('topbar-notification-tone')).toHaveTextContent('atencion')
    })

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Mark read from history' })))

    expect(markCollaboratorNotificationRead).toHaveBeenCalledWith('notice-a')
    await waitFor(() => expect(screen.getByTestId('topbar-notification-tone')).toHaveTextContent('neutro'))
  })
})

function SharedFeeds() {
  const topbar = useNotificationItems()
  const history = useNotificationItems(true)
  const older = history.items.find((notice) => notice.id === 'notice-older')
  return (
    <>
      <span data-testid="topbar-unread">{topbar.unreadCount}</span>
      <button type="button" onClick={() => void history.items[0]?.onSelect?.()}>
        Mark first read from history
      </button>
      <button type="button" onClick={() => history.loadMore()}>Load older in history</button>
      <button type="button" disabled={!older} onClick={() => void older?.onSelect?.()}>
        Mark older read from history
      </button>
    </>
  )
}

describe('shared unread counter (SAFE-20)', () => {
  const older = { ...item, id: 'notice-older', titulo: 'Solicitud anterior' }

  beforeEach(() => {
    vi.clearAllMocks()
    portal.serverOwnedCompanyIds = new Set<string>()
  })

  it('updates the company topbar counter when a notice is read from the history screen', async () => {
    auth.user = { userId: 'company-a', role: 'EMPRESA' }
    portal.serverOwnedCompanyIds = new Set(['company-1'])
    vi.mocked(processTaxReminders).mockResolvedValue({ created: 0 } as never)
    vi.mocked(getNotifications).mockResolvedValue({ items: [item], unread_count: 3 })
    vi.mocked(markNotificationRead).mockResolvedValue({
      id: item.id, leida: true, read_at: '2026-10-02T12:01:00Z',
    })
    render(<SharedFeeds />)
    await waitFor(() => expect(screen.getByTestId('topbar-unread')).toHaveTextContent('3'))

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Mark first read from history' })))

    expect(markNotificationRead).toHaveBeenCalledWith('notice-a')
    await waitFor(() => expect(screen.getByTestId('topbar-unread')).toHaveTextContent('2'))
  })

  it('updates the collaborator topbar counter for a notice the topbar never loaded', async () => {
    auth.user = { userId: 'collaborator-a', role: 'COLABORADOR' }
    vi.mocked(getCollaboratorNotifications).mockImplementation(async (query = {}) => (
      query.cursor
        ? { items: [older], next_cursor: null, unread_count: 2 }
        : { items: [item], next_cursor: 'page-2', unread_count: 2 }
    ))
    vi.mocked(markCollaboratorNotificationRead).mockResolvedValue({
      id: older.id, leida: true, read_at: '2026-10-02T12:01:00Z',
    })
    render(<SharedFeeds />)
    await waitFor(() => expect(screen.getByTestId('topbar-unread')).toHaveTextContent('2'))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Load older in history' })))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mark older read from history' })).toBeEnabled())

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Mark older read from history' })))

    expect(markCollaboratorNotificationRead).toHaveBeenCalledWith('notice-older')
    await waitFor(() => expect(screen.getByTestId('topbar-unread')).toHaveTextContent('1'))
  })
})

describe('company notice destinations across companies (SAFE-20)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    auth.user = { userId: 'company-a', role: 'EMPRESA' }
    portal.serverOwnedCompanyIds = new Set(['company-1', 'company-2'])
    portal.empresaActivaId = 'company-1'
    vi.mocked(processTaxReminders).mockResolvedValue({ created: 0 } as never)
  })

  it('activates the owning company before opening a notice from another company', async () => {
    vi.mocked(getNotifications).mockResolvedValue({
      items: [
        { ...item, id: 'other', empresa_id: 'company-2', enlace_destino: '/app/obligaciones/b' },
        { ...item, id: 'same', empresa_id: 'company-1', enlace_destino: '/app/obligaciones/a' },
      ],
      unread_count: 2,
    })
    const { result } = renderHook(() => useNotificationItems())
    await waitFor(() => expect(result.current.items).toHaveLength(2))

    await act(async () => result.current.items[0]?.prepararApertura?.())
    expect(portal.setEmpresaActiva).toHaveBeenCalledWith('company-2')
    expect(result.current.items[1]?.prepararApertura).toBeUndefined()
  })
})
