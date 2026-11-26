import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { EstadoInicialColaborador } from '@/portal/components/EstadoInicialColaborador'
import type { CollaboratorRequest } from './request-mapping'
import { SolicitudesPendientesPanel } from './SolicitudesPendientesPanel'
import { ProximasCitasPanel } from './ProximasCitasPanel'
import { HistorialSolicitudes } from './HistorialSolicitudes'
import { DetalleSolicitudPanel } from './DetalleSolicitudPanel'
import { useOwnCollaboratorRequests } from './use-own-collaborator-requests'
import { AceptarSolicitudDialog } from './AceptarSolicitudDialog'
import { RechazarSolicitudDialog } from './RechazarSolicitudDialog'

type ResponseAction = { kind: 'accept' | 'reject'; solicitud: CollaboratorRequest }

export function SolicitudesScreen() {
  const navigate = useNavigate()
  const { solicitudId } = useParams<{ solicitudId?: string }>()
  const ownRequests = useOwnCollaboratorRequests()
  const [responseAction, setResponseAction] = useState<ResponseAction | null>(null)
  const [detailRefreshVersion, setDetailRefreshVersion] = useState(0)

  const responseUpdated = () => {
    ownRequests.reload()
    setDetailRefreshVersion((version) => version + 1)
  }

  const abrirDetalle = (solicitud: CollaboratorRequest) => navigate(`/app/solicitudes/${solicitud.id}`)
  const cerrarDetalle = () => navigate('/app/solicitudes')

  return (
    <section className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">Solicitudes y citas</h1>
          <p className="mt-1.5 max-w-[62ch] text-[14.5px] leading-relaxed text-ink-700">
            Responde a las empresas, revisa tu agenda y consulta tu historial.
          </p>
        </div>
        {!ownRequests.sinPerfil && (
          <Button type="button" variant="outline" onClick={ownRequests.reload} disabled={ownRequests.isLoading}>
            <RefreshCw aria-hidden="true" /> Actualizar
          </Button>
        )}
      </header>

      {ownRequests.isLoading ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Cargando tus solicitudes…</span>
          {[0, 1].map((n) => (
            <div key={n} aria-hidden="true" className="flex items-center gap-3.5 rounded-2xl border border-line bg-card p-5">
              <div className="size-11 animate-pulse rounded-xl bg-surface" />
              <div className="flex flex-1 flex-col gap-2">
                <div className="h-4 w-1/3 animate-pulse rounded bg-surface" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-surface" />
              </div>
            </div>
          ))}
        </div>
      ) : ownRequests.sinPerfil ? (
        <EstadoInicialColaborador descripcion="Cuando SAFE apruebe tu postulación, aquí recibirás las solicitudes de las empresas y verás tus citas." />
      ) : ownRequests.error ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-line bg-card p-6 text-center">
          <p className="text-sm text-ink-700">{ownRequests.error}</p>
          <Button type="button" variant="outline" size="lg" onClick={ownRequests.reload}>
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-8">
              <SolicitudesPendientesPanel
                solicitudes={ownRequests.requests}
                onVerDetalle={abrirDetalle}
                onAceptar={(solicitud) => setResponseAction({ kind: 'accept', solicitud })}
                onRechazar={(solicitud) => setResponseAction({ kind: 'reject', solicitud })}
              />
            </div>
            <aside aria-label="Agenda de citas" className="min-w-0 xl:col-span-4">
              <ProximasCitasPanel solicitudes={ownRequests.requests} />
            </aside>
          </div>

          <HistorialSolicitudes solicitudes={ownRequests.requests} onVerDetalle={abrirDetalle} />
        </>
      )}

      {solicitudId && (
        <DetalleSolicitudPanel
          solicitudId={solicitudId}
          onCerrar={cerrarDetalle}
          onAceptar={(solicitud) => setResponseAction({ kind: 'accept', solicitud })}
          onRechazar={(solicitud) => setResponseAction({ kind: 'reject', solicitud })}
          onCompletada={responseUpdated}
          refreshVersion={detailRefreshVersion}
        />
      )}

      {responseAction?.kind === 'accept' && (
        <AceptarSolicitudDialog
          solicitud={responseAction.solicitud}
          onCerrar={() => setResponseAction(null)}
          onExito={() => setResponseAction(null)}
          onActualizado={responseUpdated}
        />
      )}
      {responseAction?.kind === 'reject' && (
        <RechazarSolicitudDialog
          solicitud={responseAction.solicitud}
          onCerrar={() => setResponseAction(null)}
          onExito={() => setResponseAction(null)}
          onActualizado={responseUpdated}
        />
      )}
    </section>
  )
}
