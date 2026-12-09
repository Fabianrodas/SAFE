import { useRef, useState } from 'react'
import { ApiRequestError, resolveAdminIncident, stepUpAdminAuthorization, type AdminOperationalIncident } from '@/api/public'
import { AdminButton } from '@/portal/admin/components/ui/AdminButton'
import { AdminDrawer } from '@/portal/admin/components/ui/AdminDrawer'
import { AdminStatusBadge } from '@/portal/admin/components/ui/AdminStatusBadge'
import { formatDate } from '@/portal/admin/lib/format'
import { etiqueta, modulo } from '@/portal/admin/lib/etiquetas'

type AdminIncidentDrawerProps = {
  incident: AdminOperationalIncident | null
  onClose: () => void
  onResolved: () => void
}

export function AdminIncidentDrawer(props: AdminIncidentDrawerProps) {
  return <IncidentDrawer key={props.incident?.id} {...props} />
}

function IncidentDrawer({ incident, onClose, onResolved }: AdminIncidentDrawerProps) {
  const [resolving, setResolving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const resolvingRef = useRef(false)

  const resolve = async () => {
    if (!incident || incident.estado === 'RESUELTA' || resolvingRef.current) return
    resolvingRef.current = true
    setResolving(true)
    setError(null)
    try {
      await stepUpAdminAuthorization(code)
      await resolveAdminIncident(incident.id)
      onResolved()
      onClose()
    } catch (cause) {
      setError(cause instanceof ApiRequestError ? cause.message : 'No se pudo resolver la incidencia.')
    } finally {
      resolvingRef.current = false
      setResolving(false)
    }
  }

  return (
    <AdminDrawer
      open={Boolean(incident)}
      title={incident?.codigo ?? 'Incidencia'}
      subtitle={incident?.titulo}
      onClose={onClose}
      footer={incident?.estado !== 'RESUELTA'
        ? <AdminButton variant="success" onClick={() => { void resolve() }} disabled={resolving || code.length !== 6}>
            {resolving ? 'Resolviendo…' : 'Marcar como resuelta'}
          </AdminButton>
        : <AdminButton onClick={onClose}>Cerrar</AdminButton>}
    >
      {incident ? <>
        {error && <p className="mb-4 rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger" role="alert">{error}</p>}
        <section className="drawer-section">
          <h3>Información general</h3>
          <dl className="detail-list">
            <div className="detail-row"><dt>Estado</dt><dd><AdminStatusBadge status={incident.estado} /></dd></div>
            <div className="detail-row"><dt>Módulo</dt><dd>{modulo(incident.modulo)}</dd></div>
            <div className="detail-row"><dt>Código de error</dt><dd>{incident.codigo_error ? etiqueta(incident.codigo_error) : '—'}</dd></div>
            <div className="detail-row"><dt>Registro asociado</dt><dd>{incident.log_id ?? 'No disponible'}</dd></div>
            <div className="detail-row"><dt>Creada</dt><dd>{formatDate(incident.created_at, true)}</dd></div>
            <div className="detail-row"><dt>Actualizada</dt><dd>{formatDate(incident.updated_at, true)}</dd></div>
            {incident.resolved_at && <div className="detail-row"><dt>Resuelta</dt><dd>{formatDate(incident.resolved_at, true)}</dd></div>}
          </dl>
        </section>
        <section className="drawer-section">
          <h3>Descripción</h3>
          <p>{incident.descripcion}</p>
        </section>
        {incident.estado !== 'RESUELTA' && <section className="drawer-section">
          <label className="admin-select-control w-full">
            <span>Código de autenticación</span>
            <input
              aria-label="Código de autenticación"
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            />
          </label>
          <p className="mt-2 text-sm text-ink-500">Para resolverla se pide tu código de verificación.</p>
        </section>}
      </> : null}
    </AdminDrawer>
  )
}
