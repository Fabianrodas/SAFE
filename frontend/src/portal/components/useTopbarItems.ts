import { useEffect, useState } from 'react'
import { useAuth } from '@/auth/AuthContext'
import {
  getCollaboratorNotifications,
  getNotifications,
  markCollaboratorNotificationRead,
  markNotificationRead,
  processTaxReminders,
  type ApiNotification,
} from '@/api/public'
import { notificaciones, obligaciones } from '@/portal/data/semilla-portal'
import { usePortalData } from '@/portal/PortalDataContext'
import { HOY_OBLIGACIONES } from '@/portal/obligaciones/calculo'
import { formatFecha } from '@/portal/obligaciones/formato'
import type { PanelItem } from './NotificationsPanel'

const COLLABORATOR_NOTIFICATION_READ_EVENT = 'safe:collaborator-notification-read'

export function useAlertItems(): PanelItem[] {
  const { empresaActiva, obligacionesEmpresa, serverOwnedCompanyIds } = usePortalData()
  const persisted = serverOwnedCompanyIds.has(empresaActiva.id)

  if (!persisted) {
    return obligaciones
      .filter((o) => o.tono !== 'positivo')
      .map((o) => ({ id: o.id, titulo: o.nombre, mensaje: `Vence ${o.vence} · ${o.monto}`, fecha: o.estado, tono: o.tono }))
  }
  return (obligacionesEmpresa[empresaActiva.id] ?? [])
    .filter((item) => !item.fechaCumplimiento)
    .map((item) => ({
      id: item.id,
      titulo: item.obligacionCodigo,
      mensaje: `Vence ${formatFecha(item.fechaLimite)}`,
      fecha: item.recordatorioActivo ? `Recordatorio · ${item.diasAnticipacion ?? 7} días` : 'Sin recordatorio',
      tono: item.fechaLimite < HOY_OBLIGACIONES ? 'critico' : 'atencion',
    }))
}

export function useNotificationItems(processRemindersOnLoad = false) {
  const { user } = useAuth()
  const { serverOwnedCompanyIds } = usePortalData()
  const [persistedItems, setPersistedItems] = useState<ApiNotification[]>([])
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [unreadCount, setUnreadCount] = useState<number | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const esEmpresaPersistida = user?.role === 'EMPRESA' && serverOwnedCompanyIds.size > 0
  const esColaborador = user?.role === 'COLABORADOR'
  const feedKey = esEmpresaPersistida || esColaborador
    ? `${user?.role}:${user?.userId ?? ''}:${version}:${processRemindersOnLoad ? 1 : 0}`
    : null

  useEffect(() => {
    if (!feedKey) return
    let active = true
    const load = esColaborador
      ? getCollaboratorNotifications()
      : processRemindersOnLoad
        ? processTaxReminders().catch(() => undefined).then(() => getNotifications())
        : getNotifications()
    void load
      .then((result) => {
        if (active) {
          setPersistedItems(result.items)
          setNextCursor(result.next_cursor ?? null)
          setUnreadCount(result.unread_count ?? result.items.filter((n) => !n.leida).length)
          setLoadError(null)
          setLoadedKey(feedKey)
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setPersistedItems([])
          setNextCursor(null)
          setUnreadCount(0)
          setLoadError(cause instanceof Error ? cause.message : 'No se pudieron cargar tus notificaciones.')
          setLoadedKey(feedKey)
        }
      })
    return () => {
      active = false
    }
  }, [esColaborador, feedKey, processRemindersOnLoad])

  useEffect(() => {
    if (!esColaborador) return
    const handleCollaboratorNotificationRead = (event: Event) => {
      const notificationId = (event as CustomEvent<{ id?: string }>).detail?.id
      if (!notificationId) return
      setPersistedItems((current) => {
        if (current.some((notice) => notice.id === notificationId && !notice.leida)) {
          setUnreadCount((count) => Math.max(0, (count ?? 0) - 1))
        }
        return current.map((notice) => notice.id === notificationId ? { ...notice, leida: true } : notice)
      })
    }
    window.addEventListener(COLLABORATOR_NOTIFICATION_READ_EVENT, handleCollaboratorNotificationRead)
    return () => window.removeEventListener(
      COLLABORATOR_NOTIFICATION_READ_EVENT,
      handleCollaboratorNotificationRead,
    )
  }, [esColaborador])

  const isPersistedFeed = esEmpresaPersistida || esColaborador
  const items: PanelItem[] = isPersistedFeed
    ? loadedKey === feedKey ? persistedItems.map((item) => ({
      id: item.id,
      titulo: item.titulo,
      mensaje: item.mensaje,
      fecha: formatFecha(item.created_at.slice(0, 10)),
      tono: item.leida ? 'neutro' : item.prioridad === 'URGENTE' ? 'critico' : 'atencion',
      ...(item.enlace_destino ? { destino: item.enlace_destino } : {}),
      ...(item.leida
        ? {}
        : {
          onSelect: async () => {
            try {
                if (esColaborador) await markCollaboratorNotificationRead(item.id)
                else await markNotificationRead(item.id)
                if (esColaborador) {
                  window.dispatchEvent(new CustomEvent(COLLABORATOR_NOTIFICATION_READ_EVENT, {
                    detail: { id: item.id },
                  }))
                } else {
                  setPersistedItems((current) => current.map((notice) =>
                    notice.id === item.id ? { ...notice, leida: true } : notice,
                  ))
                  setUnreadCount((count) => Math.max(0, (count ?? 0) - 1))
                }
                setLoadError(null)
              } catch (cause) {
                setLoadError(cause instanceof Error ? cause.message : 'No se pudo marcar la notificación como leída.')
              }
            },
          }),
    })) : []
    : notificaciones.map((n) => ({
        id: n.id,
        titulo: n.titulo,
        mensaje: n.mensaje,
        fecha: n.fecha,
        tono: n.leida ? 'neutro' : 'atencion',
      }))

  // Pide la página siguiente con el cursor guardado. Si falla, conserva lo ya cargado y el cursor,
  // así el reintento continúa donde quedó y no repite filas (se deduplica por id).
  const loadMore = async () => {
    if (!nextCursor || loadingMore) return
    setLoadingMore(true)
    try {
      const page = esColaborador
        ? await getCollaboratorNotifications({ cursor: nextCursor })
        : await getNotifications({ cursor: nextCursor })
      setPersistedItems((current) => {
        const known = new Set(current.map((notice) => notice.id))
        return [...current, ...page.items.filter((notice) => !known.has(notice.id))]
      })
      setNextCursor(page.next_cursor ?? null)
      setLoadError(null)
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'No pudimos cargar los avisos anteriores.')
    } finally {
      setLoadingMore(false)
    }
  }

  return {
    items,
    unreadCount: isPersistedFeed
      ? unreadCount ?? 0
      : notificaciones.filter((n) => !n.leida).length,
    hasMore: isPersistedFeed && nextCursor !== null,
    loadMore: () => { void loadMore() },
    loadingMore,
    isLoading: isPersistedFeed && loadedKey !== feedKey,
    error: loadedKey === feedKey ? loadError : null,
    reload: () => setVersion((current) => current + 1),
  }
}
