import { AlertsNotificationsScreen } from './AlertsNotificationsScreen'
import { useNotificationItems } from './useTopbarItems'

export function NotificacionesScreen() {
  const feed = useNotificationItems(true)
  return (
    <AlertsNotificationsScreen
      titulo="Notificaciones"
      descripcion="Historial de novedades de tu cuenta en SAFE."
      items={feed.items}
      isLoading={feed.isLoading}
      error={feed.error}
      onRetry={feed.reload}
      onLoadMore={feed.hasMore ? feed.loadMore : undefined}
      loadingMore={feed.loadingMore}
      emptyMessage="Aún no hay notificaciones."
    />
  )
}
