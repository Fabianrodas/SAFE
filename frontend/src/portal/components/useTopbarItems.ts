import { useEffect, useState } from 'react'
import { useAuth } from '@/auth/AuthContext'
import { getNotifications, markNotificationRead, processTaxReminders, type ApiNotification } from '@/api/public'
import { notificaciones, obligaciones } from '@/portal/data/semilla-portal'
import { usePortalData } from '@/portal/PortalDataContext'
import { HOY_OBLIGACIONES } from '@/portal/obligaciones/calculo'
import { formatFecha } from '@/portal/obligaciones/formato'
import type { PanelItem } from './NotificationsPanel'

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

export function useNotificationItems(processRemindersOnLoad = false): PanelItem[] {
  const { user } = useAuth()
  const { notificacionesColaborador, serverOwnedCompanyIds } = usePortalData()
  const [persistedItems, setPersistedItems] = useState<ApiNotification[]>([])
  const esEmpresaPersistida = user?.role === 'EMPRESA' && serverOwnedCompanyIds.size > 0

  useEffect(() => {
    if (!esEmpresaPersistida) return
    let active = true
    const load = processRemindersOnLoad
      ? processTaxReminders().catch(() => undefined).then(() => getNotifications())
      : getNotifications()
    void load
      .then((result) => {
        if (active) setPersistedItems(result.items)
      })
      .catch(() => {
        if (active) setPersistedItems([])
      })
    return () => {
      active = false
    }
  }, [esEmpresaPersistida, processRemindersOnLoad, user?.userId])

  if (esEmpresaPersistida) {
    return persistedItems.map((item) => ({
      id: item.id,
      titulo: item.titulo,
      mensaje: item.mensaje,
      fecha: formatFecha(item.created_at.slice(0, 10)),
      tono: item.leida ? 'neutro' : item.prioridad === 'URGENTE' ? 'critico' : 'atencion',
      ...(item.leida
        ? {}
        : {
            onSelect: async () => {
              try {
                await markNotificationRead(item.id)
                setPersistedItems((current) => current.map((notice) =>
                  notice.id === item.id ? { ...notice, leida: true } : notice,
                ))
              } catch {
                // The notification stays unread if the server cannot persist the read state.
              }
            },
          }),
    }))
  }

  return user?.role === 'COLABORADOR'
    ? notificacionesColaborador.map((n) => ({
        id: n.id,
        titulo: n.titulo,
        mensaje: n.mensaje,
        fecha: formatFecha(n.createdAt.slice(0, 10)),
        tono: n.leida ? 'neutro' : 'atencion',
      }))
    : notificaciones.map((n) => ({
        id: n.id,
        titulo: n.titulo,
        mensaje: n.mensaje,
        fecha: n.fecha,
        tono: n.leida ? 'neutro' : 'atencion',
      }))
}
