import { useCallback, useEffect, useState } from 'react'
import {
  cancelAccountDeletionRequest,
  createAccountDeletionRequest,
  getAccountDeletionRequest,
  type AccountDeletionRequest,
} from '@/api/public'
import { Button } from '@/components/ui/button'
import { formatFecha } from '@/portal/obligaciones/formato'
import { EliminarCuentaModal } from './EliminarCuentaModal'

function mensaje(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

/** Solicitud de eliminación revisable (D11): no borra datos ni cierra la sesión. */
export function SolicitudEliminacionCuenta({ deshabilitado = false, modoTour = false }: { deshabilitado?: boolean; modoTour?: boolean }) {
  return <SolicitudCuenta key={String(modoTour)} deshabilitado={deshabilitado} modoTour={modoTour} />
}

function SolicitudCuenta({ deshabilitado, modoTour }: { deshabilitado: boolean; modoTour: boolean }) {
  const [solicitud, setSolicitud] = useState<AccountDeletionRequest | null>(null)
  const [cargando, setCargando] = useState(!modoTour)
  const [errorCarga, setErrorCarga] = useState('')
  const [reintento, setReintento] = useState(0)
  const [modalAbierto, setModalAbierto] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [errorAccion, setErrorAccion] = useState('')
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    if (modoTour) return
    let vigente = true
    void getAccountDeletionRequest()
      .then((resultado) => {
        if (!vigente) return
        setSolicitud(resultado)
        setErrorCarga('')
      })
      .catch((error: unknown) => {
        if (vigente) setErrorCarga(mensaje(error, 'No pudimos consultar tu solicitud de eliminación.'))
      })
      .finally(() => {
        if (vigente) setCargando(false)
      })
    return () => {
      vigente = false
    }
  }, [reintento, modoTour])

  const reintentar = () => {
    setCargando(true)
    setErrorCarga('')
    setReintento((n) => n + 1)
  }

  const enviar = useCallback(async (motivo: string) => {
    if (modoTour) {
      setErrorAccion('')
      setAviso('La solicitud solo se simuló en el modo Tour; tu cuenta sigue activa.')
      return
    }
    const creada = await createAccountDeletionRequest(motivo)
    setSolicitud(creada)
    setErrorAccion('')
    setAviso('Recibimos tu solicitud. El equipo SAFE la revisará; verás aquí el resultado.')
  }, [modoTour])

  const cancelar = async () => {
    if (cancelando || modoTour) return
    setCancelando(true)
    setErrorAccion('')
    setAviso('')
    try {
      setSolicitud(await cancelAccountDeletionRequest())
      setAviso('Cancelaste la solicitud. Tu cuenta sigue activa.')
    } catch (error) {
      setErrorAccion(mensaje(error, 'No pudimos cancelar la solicitud. Intenta nuevamente.'))
    } finally {
      setCancelando(false)
    }
  }

  const pendiente = solicitud?.estado === 'PENDIENTE'

  return (
    <div className="flex flex-col gap-2 md:items-end md:text-right">
      {cargando && <p className="text-sm text-ink-600">Consultando solicitud de eliminación…</p>}
      {!cargando && errorCarga && (
        <div role="alert" className="flex flex-wrap items-center gap-2.5 text-sm text-red-700">
          <span>{errorCarga}</span>
          <Button variant="outline" size="sm" onClick={reintentar}>
            Reintentar
          </Button>
        </div>
      )}
      {!cargando && !errorCarga && pendiente && solicitud && (
        <p className="text-sm text-ink-700">
          Tu solicitud de eliminación está en revisión desde el {formatFecha(solicitud.creado_en.slice(0, 10))}.
          Tu cuenta sigue activa.
        </p>
      )}
      {!cargando && !errorCarga && solicitud?.estado === 'RECHAZADA' && (
        <p className="text-sm text-ink-700">
          Tu última solicitud fue rechazada
          {solicitud.nota_resolucion ? `: ${solicitud.nota_resolucion}` : '.'}
        </p>
      )}
      {aviso && (
        <p role="status" className="mt-1.5 text-sm text-ink-700">
          {aviso}
        </p>
      )}
      {errorAccion && (
        <p role="alert" className="mt-1.5 text-sm text-red-700">
          {errorAccion}
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        {pendiente ? (
          <Button key="cancelar" variant="outline" disabled={deshabilitado || cancelando} onClick={() => void cancelar()}>
            {cancelando ? 'Cancelando…' : 'Cancelar solicitud'}
          </Button>
        ) : (
          <Button
            key="eliminar"
            variant="destructive"
            disabled={deshabilitado || cargando || Boolean(errorCarga)}
            onClick={() => setModalAbierto(true)}
          >
            Eliminar cuenta
          </Button>
        )}
      </div>
      <EliminarCuentaModal abierto={modalAbierto} onCerrar={() => setModalAbierto(false)} onConfirmar={enviar} />
    </div>
  )
}
