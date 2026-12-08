import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, ChevronDown, ShieldCheck, TriangleAlert } from 'lucide-react'
import { useAuth } from '@/auth/AuthContext'
import { useAdminSecurityAlerts } from '@/portal/admin/security/AdminSecurityAlertsContext'
import { AccountMenu } from '@/portal/components/AccountMenu'
import { BotonTema } from '@/portal/components/BotonTema'
import { NotificationsPanel, type PanelItem } from '@/portal/components/NotificationsPanel'
import { MobileMenuButton } from '@/portal/components/MobileNavigationDrawer'
import { useNotificationItems } from '@/portal/components/useTopbarItems'
import { formatDate } from '@/portal/admin/lib/format'

const GRAVEDAD_TONO: Record<string, PanelItem['tono']> = {
  ALTA: 'critico',
  MEDIA: 'atencion',
  BAJA: 'neutro',
}

export function AdminTopbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { alerts, error, isLoading, reload } = useAdminSecurityAlerts()
  const [openPanel, setOpenPanel] = useState<'alerts' | 'notifications' | 'account' | null>(null)
  const notificationFeed = useNotificationItems()

  const alertItems: PanelItem[] = alerts
    .map((item) => ({
      id: item.id,
      titulo: item.titulo,
      mensaje: `${item.cuenta} · ${item.ubicacion}`,
      fecha: formatDate(item.created_at),
      tono: GRAVEDAD_TONO[item.gravedad] ?? 'atencion',
    }))

  const togglePanel = (panel: 'alerts' | 'notifications' | 'account') => {
    // Al abrir la campana se recarga, para ver postulaciones o incidencias recién llegadas.
    if (panel === 'notifications' && openPanel !== panel && !notificationFeed.isLoading) {
      notificationFeed.reload()
    }
    setOpenPanel((current) => (current === panel ? null : panel))
  }

  const irAAlertasSeguridad = () => {
    setOpenPanel(null)
    navigate('/app/admin/alertas-seguridad')
  }

  return (
    <header className="sticky top-0 z-20 flex min-h-[60px] items-center gap-1 border-b border-line bg-card px-2 sm:gap-3 sm:px-4">
      <MobileMenuButton onOpen={onOpenMenu} />
      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:flex-none">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-500/12 text-navy-600">
          <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-[14px] font-semibold text-ink-900">Administración</span>
          <span className="truncate text-[12px] text-ink-700">
            {user?.mfaHabilitado ? 'Acceso protegido con 2FA' : 'Activa 2FA para administrar'}
          </span>
        </span>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <BotonTema />
        <div className="relative">
          <button
            type="button"
            onClick={() => togglePanel('alerts')}
            aria-label="Alertas de seguridad"
            aria-expanded={openPanel === 'alerts'}
            className="relative grid h-11 w-11 place-items-center rounded-lg text-ink-700 hover:bg-surface"
          >
            <TriangleAlert className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden="true" />
            {alertItems.length > 0 && (
              <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-brand px-1 text-[10px] font-bold text-navy-900">
                {alertItems.length}
              </span>
            )}
          </button>
          {openPanel === 'alerts' && (
            <NotificationsPanel
              title="Alertas de seguridad"
              items={alertItems}
              emptyMessage="No hay alertas activas de autenticación en los últimos 10 minutos."
              onClose={() => setOpenPanel(null)}
              onNavigate={irAAlertasSeguridad}
              isLoading={isLoading}
              error={error}
              onRetry={() => { void reload() }}
            />
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => togglePanel('notifications')}
            aria-label="Notificaciones"
            aria-expanded={openPanel === 'notifications'}
            className="relative grid h-11 w-11 place-items-center rounded-lg text-ink-700 hover:bg-surface"
          >
            <Bell className="h-[19px] w-[19px]" strokeWidth={1.7} aria-hidden="true" />
            {notificationFeed.unreadCount > 0 && (
              <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-navy-500 px-1 text-[10px] font-bold text-white">
                {notificationFeed.unreadCount > 99 ? '99+' : notificationFeed.unreadCount}
              </span>
            )}
          </button>
          {openPanel === 'notifications' && (
            <NotificationsPanel
              title="Notificaciones"
              items={notificationFeed.items}
              emptyMessage="Aún no hay avisos de postulaciones o incidencias."
              onClose={() => setOpenPanel(null)}
              onNavigate={() => { setOpenPanel(null); navigate('/app/notificaciones') }}
              isLoading={notificationFeed.isLoading}
              error={notificationFeed.error}
              onRetry={notificationFeed.reload}
              onLoadMore={notificationFeed.hasMore ? notificationFeed.loadMore : undefined}
            />
          )}
        </div>

        <span aria-hidden="true" className="mx-1 hidden h-6.5 w-px bg-line sm:block" />

        <div className="relative">
          <button
            type="button"
            onClick={() => togglePanel('account')}
            aria-haspopup="true"
            aria-expanded={openPanel === 'account'}
            aria-label={`Menú de cuenta de ${user?.nombres ?? 'usuario'}`}
            className="flex min-h-11 items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-surface"
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-navy-600 text-[12px] font-bold text-white">
              {user?.iniciales}
            </span>
            <span className="hidden whitespace-nowrap text-[13.5px] font-semibold text-ink-900 sm:block">
              {user?.nombres.split(' ')[0]}
            </span>
            <ChevronDown className="hidden h-[15px] w-[15px] text-ink-500 sm:block" aria-hidden="true" />
          </button>
          {openPanel === 'account' && <AccountMenu onClose={() => setOpenPanel(null)} />}
        </div>
      </div>
    </header>
  )
}
