import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDrawer } from '@/portal/admin/components/ui/AdminDrawer'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { formatDate } from '@/portal/admin/lib/format'
import type { AdminSecurityAlert } from '@/api/public'

export function AdminSecurityAlertDrawer({ alert, onClose }: { alert: AdminSecurityAlert | null; onClose: () => void }) {
  return (
    <AdminDrawer
      open={Boolean(alert)}
      title={alert?.titulo ?? 'Alerta de seguridad'}
      subtitle={alert?.tipo}
      onClose={onClose}
      footer={<AdminButton onClick={onClose}>Cerrar</AdminButton>}
    >
      {alert ? <>
        <section className="drawer-section">
          <h3>Información general</h3>
          <dl className="detail-list">
            <div className="detail-row"><dt>Estado</dt><dd><AdminStatusBadge status={alert.estado} /></dd></div>
            <div className="detail-row"><dt>Gravedad</dt><dd><AdminStatusBadge status={alert.gravedad} /></dd></div>
            <div className="detail-row"><dt>Intentos consecutivos</dt><dd>{alert.intentos}</dd></div>
            <div className="detail-row"><dt>Dirección IP</dt><dd>{alert.direccion_ip}</dd></div>
            <div className="detail-row"><dt>Cuenta</dt><dd>{alert.cuenta}</dd></div>
            <div className="detail-row"><dt>Ubicación</dt><dd>{alert.ubicacion}</dd></div>
            <div className="detail-row"><dt>Alerta generada</dt><dd>{formatDate(alert.created_at, true)}</dd></div>
            <div className="detail-row"><dt>Último intento</dt><dd>{formatDate(alert.last_seen_at, true)}</dd></div>
          </dl>
        </section>
        <section className="drawer-section">
          <h3>Regla de detección</h3>
          <p>{alert.descripcion}</p>
          <p className="mt-2 text-sm text-ink-500">La alerta es una proyección temporal del registro de accesos. Se oculta cuando los intentos salen de la ventana de 10 minutos.</p>
        </section>
      </> : null}
    </AdminDrawer>
  )
}
