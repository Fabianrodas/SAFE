import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCollaboratorNotifications,
  markCollaboratorNotificationRead,
} from '@/api/public'
import { useNotificationItems } from './useTopbarItems'

const auth = vi.hoisted(() => ({ user: { userId: 'collaborator-a', role: 'COLABORADOR' } as { userId: string; role: string } | null }))
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('@/portal/PortalDataContext', () => ({
  usePortalData: () => ({ serverOwnedCompanyIds: new Set<string>() }),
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
