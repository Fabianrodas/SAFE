import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import type { CollaboratorRequest } from './request-mapping'
import { SolicitudesKpis } from './SolicitudesKpis'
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
      <div>
        <h1 className="font-display text-[28px] font-bold leading-tight text-ink-900">Solicitudes y citas</h1>
        <p className="mt-1.5 max-w-[62ch] text-[14.5px] leading-relaxed text-ink-700">
          Revisa las solicitudes de empresas y consulta tu historial.
        </p>
      </div>

      {ownRequests.isLoading ? (
        <p role="status" className="surface-card p-6 text-center text-sm text-ink-500">
          Cargando tus solicitudes…
        </p>
      ) : ownRequests.error ? (
        <div role="alert" className="surface-card flex flex-col items-center gap-3 p-6 text-center">
          <p className="text-sm text-ink-600">{ownRequests.error}</p>
          <Button type="button" variant="outline" size="lg" onClick={ownRequests.reload}>
            Reintentar
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-8">
              <SolicitudesPendientesPanel
                solicitudes={ownRequests.requests}
                onVerDetalle={abrirDetalle}
                onAceptar={(solicitud) => setResponseAction({ kind: 'accept', solicitud })}
                onRechazar={(solicitud) => setResponseAction({ kind: 'reject', solicitud })}
              />
            </div>
            <aside aria-label="Agenda y resumen de solicitudes" className="flex min-w-0 flex-col gap-4 xl:col-span-4">
              <ProximasCitasPanel solicitudes={ownRequests.requests} />
              <SolicitudesKpis solicitudes={ownRequests.requests} />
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
