import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  createPaymentMethod,
  deletePaymentMethod,
  getPaymentMethods,
  setDefaultPaymentMethod,
  updatePaymentMethodExpiration,
  type PaymentMethod,
} from '@/api/public'
import { Card } from '@/portal/components/Card'
import { formatExpiracion } from './formato'
import { MetodoPagoModal } from './MetodoPagoModal'

export function MetodosPagoScreen() {
  const navigate = useNavigate()
  const [modal, setModal] = useState<{ modo: 'agregar' } | { modo: 'editar'; metodo: PaymentMethod } | null>(
    null,
  )
  const [metodosPago, setMetodosPago] = useState<PaymentMethod[]>([])
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState(false)
  const [errorAccion, setErrorAccion] = useState('')

  const cargarMetodos = useCallback(async () => {
    try {
      setMetodosPago(await getPaymentMethods())
      setErrorCarga(false)
    } catch {
      setErrorCarga(true)
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    getPaymentMethods().then((methods) => {
      if (active) {
        setMetodosPago(methods)
        setErrorCarga(false)
      }
    }).catch(() => {
      if (active) setErrorCarga(true)
    }).finally(() => {
      if (active) setCargando(false)
    })
    return () => { active = false }
  }, [])

  const guardarNuevo = async (data: { pan: string; cvc: string; month: number; year: number }) => {
    setMetodosPago(await createPaymentMethod(data))
    setErrorAccion('')
  }

  const editarExpiracion = async (id: string, month: number, year: number) => {
    setMetodosPago(await updatePaymentMethodExpiration(id, month, year))
    setErrorAccion('')
  }

  const eliminar = async (id: string) => {
    try {
      setMetodosPago(await deletePaymentMethod(id))
      setErrorAccion('')
    } catch (error) {
      setErrorAccion(error instanceof Error ? error.message : 'No pudimos eliminar el método de pago.')
    }
  }

  const predeterminar = async (id: string) => {
    try {
      setMetodosPago(await setDefaultPaymentMethod(id))
      setErrorAccion('')
    } catch {
      setErrorAccion('No pudimos actualizar el método predeterminado. Intenta nuevamente.')
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <button
          type="button"
          onClick={() => navigate('/app/plan')}
          className="flex min-h-8 items-center gap-1.5 text-[13px] font-semibold text-navy-500 hover:text-navy-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Mi plan
        </button>
        <div className="mt-1.5 flex flex-wrap items-end justify-between gap-3.5">
          <h1 className="text-2xl font-bold text-ink-900">Métodos de pago</h1>
          <Button onClick={() => setModal({ modo: 'agregar' })}>Agregar método</Button>
        </div>
      </div>

      {errorCarga && <p role="alert" className="text-[13px] font-semibold text-destructive">No pudimos cargar tus métodos de pago. <button type="button" className="underline" onClick={() => void cargarMetodos()}>Reintentar</button></p>}
      {errorAccion && <p role="alert" className="text-[13px] font-semibold text-destructive">{errorAccion}</p>}
      {cargando && <p role="status" className="text-sm text-ink-500">Cargando métodos de pago…</p>}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {metodosPago.map((m) => (
          <Card key={m.id} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="num text-[15px] font-bold text-ink-900">
                {m.marca} ···· {m.ultimosCuatro}
              </strong>
              {m.predeterminado && (
                <span className="rounded-full bg-emerald-soft px-2.5 py-0.5 text-[11px] font-semibold text-emerald-deep">
                  Predeterminado
                </span>
              )}
            </div>
            <p className="text-[12.5px] text-ink-700">
              {m.tipo} · {formatExpiracion(m.mesExpiracion, m.anioExpiracion)} · {m.estado}
            </p>
            <p className="text-[11.5px] text-ink-500">
              Gateway mock SAFE · el token del proveedor nunca se muestra
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setModal({ modo: 'editar', metodo: m })}>
                Editar expiración
              </Button>
              {!m.predeterminado && (
                <Button variant="outline" onClick={() => void predeterminar(m.id)}>
                  Hacer predeterminado
                </Button>
              )}
              <Button
                variant="outline"
                className="border-destructive text-destructive hover:bg-danger-soft"
                onClick={() => void eliminar(m.id)}
              >
                Eliminar
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {modal?.modo === 'agregar' && (
        <MetodoPagoModal modo="agregar" abierto onCerrar={() => setModal(null)} onAgregar={guardarNuevo} />
      )}
      {modal?.modo === 'editar' && (
        <MetodoPagoModal modo="editar" metodo={modal.metodo} abierto onCerrar={() => setModal(null)} onEditar={editarExpiracion} />
      )}
    </div>
  )
}
