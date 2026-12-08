import { Package } from 'lucide-react'
import { useRef, useState } from 'react'
import {
  ApiRequestError, createMyCollaboratorService, updateMyCollaboratorService, type CollaboratorServiceDto,
} from '@/api/public'
import { Button } from '@/components/ui/button'
import { Card } from '@/portal/components/Card'
import { formatMetaServicio } from '@/portal/marketplace/formato'
import { ICONO_SERVICIO } from '@/portal/colaborador/iconos-servicio'
import { ServicioFormDialog, type ServicioFormValues } from './ServicioFormDialog'
import { useOwnCollaboratorServices } from './use-own-collaborator-services'
import { mapOwnService } from './service-mapping'

export function ServiciosEditor() {
  const [page, setPage] = useState(1)
  const own = useOwnCollaboratorServices(false, page)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<CollaboratorServiceDto | null>(null)
  const [creationKey, setCreationKey] = useState('')
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const failedSave = useRef(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const focusHeadingOnClose = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [retryLocked, setRetryLocked] = useState(false)

  const close = () => {
    if (lock.current) return
    if (failedSave.current) own.reload()
    failedSave.current = false
    setOpen(false); setEditing(null); setDialogError(null)
  }
  const openDialog = (service: CollaboratorServiceDto | null) => {
    failedSave.current = false
    focusHeadingOnClose.current = false
    setEditing(service); setCreationKey(crypto.randomUUID()); setDialogError(null); setRetryLocked(false); setOpen(true)
  }
  const save = async (values: ServicioFormValues) => {
    if (lock.current) return
    failedSave.current = false
    lock.current = true; setBusy(true); setDialogError(null)
    const payload = {
      nombre: values.nombre, descripcion: values.descripcion || null,
      duracion_estimada_minutos: values.duracionEstimadaMinutos,
      tarifa_referencial: values.tarifaReferencial.toFixed(2), modalidad: values.modalidad, icon_key: values.iconKey,
    }
    try {
      if (editing) await updateMyCollaboratorService(editing.id, payload)
      else await createMyCollaboratorService(payload, creationKey)
      focusHeadingOnClose.current = true
      setOpen(false); setEditing(null); own.reload()
    } catch (cause) {
      failedSave.current = true
      setDialogError(cause instanceof Error ? cause.message : 'No se pudo guardar el servicio.')
      setRetryLocked((previous) => previous || (!editing && (!(cause instanceof ApiRequestError) || cause.status === 0 || cause.status >= 500)))
    } finally { lock.current = false; setBusy(false) }
  }
  const toggle = async (service: CollaboratorServiceDto) => {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(null)
    try { await updateMyCollaboratorService(service.id, { activo: !service.activo }); own.reload() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo actualizar el servicio.') }
    finally { lock.current = false; setBusy(false) }
  }

  return (
    <Card as="section" padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-[16px] font-semibold text-ink-900"><Package className="size-4.5 text-ink-500" aria-hidden="true" />Servicios</h2>
        <Button type="button" onClick={() => openDialog(null)} disabled={busy || own.isLoading || Boolean(own.error)}>
          Agregar servicio
        </Button>
      </div>
      <p className="mt-2 text-[12px] text-ink-500">Cada servicio se guarda por separado. Desactivar conserva las solicitudes y citas existentes.</p>
      {own.isLoading && <p role="status" className="mt-3">Cargando tus servicios…</p>}
      {own.error && <div className="mt-3"><p role="alert">{own.error}</p><Button type="button" onClick={own.reload}>Reintentar</Button></div>}
      {error && <p role="alert" className="mt-3 text-destructive">{error}</p>}
      {!own.isLoading && !own.error && own.services.length === 0 && <p className="mt-3.5 text-[13px] text-ink-500">Aún no has agregado servicios.</p>}
      <ul className="mt-3.5 flex flex-col gap-2.5">
        {own.services.map((service) => {
          const LucideIcon = ICONO_SERVICIO[service.icon_key]
          return (
            <li key={service.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line/70 bg-surface p-3.5">
              <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-navy-100 text-navy-700"><LucideIcon className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-[13.5px] font-semibold text-ink-900">{service.nombre}</p>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold">{service.activo ? 'Activo' : 'Inactivo'}</span>
                </div>
                {service.descripcion && <p className="mt-0.5 truncate text-[12.5px] text-ink-500">{service.descripcion}</p>}
                <p className="mt-1 text-[12px] font-medium text-navy-600">{formatMetaServicio(mapOwnService(service))}</p>
                {service.duracion_estimada_minutos === null && <p className="text-xs text-ink-500">Duración pendiente: completa el servicio para habilitar reservas.</p>}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button type="button" variant="outline" size="sm" className="min-h-10 px-3" disabled={busy} onClick={() => openDialog(service)}>Editar</Button>
                <Button type="button" variant="ghost" size="sm" className="min-h-10 px-3" disabled={busy} onClick={() => void toggle(service)}>{service.activo ? 'Desactivar' : 'Reactivar'}</Button>
              </div>
            </li>
          )
        })}
      </ul>
      {own.total > 100 && <nav aria-label="Páginas de servicios" className="mt-4 flex items-center gap-3">
        <Button type="button" disabled={page <= 1 || own.isLoading} onClick={() => setPage((value) => value - 1)}>Anterior</Button>
        <span>Página {page}</span>
        <Button type="button" disabled={page * 100 >= own.total || own.isLoading} onClick={() => setPage((value) => value + 1)}>Siguiente</Button>
      </nav>}
      <ServicioFormDialog abierto={open} servicio={editing ? mapOwnService(editing) : null}
        iconKeyInicial={editing?.icon_key ?? 'accounting'} onCerrar={close} onConfirmar={save}
        guardando={busy} errorGuardado={dialogError} borradorBloqueado={retryLocked} focoAlternativo={headingRef} enfocarRespaldoAlCerrar={focusHeadingOnClose} />
    </Card>
  )
}
