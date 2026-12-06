import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  createPaymentMethod,
  deletePaymentMethod,
  getPaymentMethods,
  setDefaultPaymentMethod,
  updatePaymentMethodExpiration,
  type PaymentMethod,
} from '@/api/public'
import { MetodoPagoModal } from './MetodoPagoModal'
import { Migas } from '@/portal/components/Migas'
import { CircleCheck, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { TarjetaVisual } from './TarjetaVisual'
import { PlanBillingNotice } from './PlanBillingNotice'
import { useMySubscription } from './useMySubscription'

export function MetodosPagoScreen() {
  const { billingMode, error: subscriptionError, onboardingPlanCode, reload: reloadSubscription } = useMySubscription()
  const [modal, setModal] = useState<{ modo: 'agregar' } | { modo: 'editar'; metodo: PaymentMethod } | null>(
    null,
  )
  const [metodosPago, setMetodosPago] = useState<PaymentMethod[]>([])
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState(false)
  const [errorAccion, setErrorAccion] = useState('')

  const cargarMetodos = useCallback(async () => {
    if (billingMode !== 'SUBSCRIPTION') return
    try {
      setMetodosPago(await getPaymentMethods())
      setErrorCarga(false)
    } catch {
      setErrorCarga(true)
    } finally {
      setCargando(false)
    }
  }, [billingMode])

  useEffect(() => {
    if (billingMode !== 'SUBSCRIPTION') return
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
  }, [billingMode])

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

  if (billingMode === 'SIMULATED' || billingMode === 'NO_SUBSCRIPTION') return (
    <div className="space-y-5">
      <div>
        <Migas etiqueta="Mi plan" actual="Métodos de pago" to="/app/plan" />
        <h1 className="mt-1.5 text-2xl font-bold text-ink-900">Métodos de pago</h1>
      </div>
      <PlanBillingNotice mode={billingMode} planCode={onboardingPlanCode} />
    </div>
  )
  if (billingMode === 'LOADING') return <p role="status" className="p-6 text-sm text-ink-600">Consultando tu estado de facturación…</p>
  if (billingMode === 'ERROR' || subscriptionError) return (
    <div role="alert" className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
      <p>No pudimos consultar tu estado de facturación.</p>
      <Button variant="outline" onClick={() => void reloadSubscription()}>Reintentar</Button>
    </div>
  )

  return (
    <div className="space-y-5">
      <div>
        <Migas etiqueta="Mi plan" actual="Métodos de pago" to="/app/plan" />
        <div className="mt-1.5 flex flex-wrap items-end justify-between gap-3.5">
          <h1 className="text-2xl font-bold text-ink-900">Métodos de pago</h1>
          <Button onClick={() => setModal({ modo: 'agregar' })}>Agregar método</Button>
        </div>
      </div>

      {errorCarga && <p role="alert" className="text-[13px] font-semibold text-destructive">No pudimos cargar tus métodos de pago. <button type="button" className="underline" onClick={() => void cargarMetodos()}>Reintentar</button></p>}
      {errorAccion && <p role="alert" className="text-[13px] font-semibold text-destructive">{errorAccion}</p>}
      {cargando && <p role="status" className="text-sm text-ink-500">Cargando métodos de pago…</p>}

      <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {metodosPago.map((m) => (
          <li key={m.id} className={`flex flex-col gap-3 rounded-2xl border bg-card p-3 ${m.predeterminado ? 'border-navy-500 ring-1 ring-navy-500/30' : 'border-line'}`}>
            <TarjetaVisual metodo={m} />
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-[14px] font-semibold text-ink-900">
                {m.marca} terminada en {m.ultimosCuatro}
              </p>
              {m.predeterminado ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-soft px-2.5 py-0.5 text-[12px] font-semibold text-emerald-deep">
                  <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" /> Predeterminada
                </span>
              ) : (
                <button type="button" onClick={() => void predeterminar(m.id)} className="rounded-md px-2 py-1 text-[12.5px] font-semibold text-navy-600 hover:bg-navy-100">
                  Hacer predeterminado
                </button>
              )}
            </div>
            <div className="flex gap-2 border-t border-line/70 px-1 pt-3">
              <Button variant="outline" size="sm" onClick={() => setModal({ modo: 'editar', metodo: m })}>
                <Pencil aria-hidden="true" /> Editar expiración
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="ml-auto border-destructive/40 text-destructive hover:bg-danger-soft"
                onClick={() => void eliminar(m.id)}
              >
                <Trash2 aria-hidden="true" /> Eliminar
              </Button>
            </div>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => setModal({ modo: 'agregar' })}
            className="grid aspect-[1.586] w-full place-items-center rounded-2xl border-2 border-dashed border-line bg-surface/40 text-ink-500 transition-colors duration-[var(--dur-fast)] hover:border-navy-500 hover:text-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40"
          >
            <span className="flex flex-col items-center gap-2 text-[14px] font-semibold">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-card shadow-[var(--shadow-card)]"><Plus className="h-5 w-5" aria-hidden="true" /></span>
              Agregar tarjeta
            </span>
          </button>
        </li>
      </ul>
      <p className="flex items-center gap-1.5 text-[12.5px] text-ink-500">
        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
        Tus tarjetas se guardan de forma segura: SAFE nunca almacena ni muestra el número completo.
      </p>

      {modal?.modo === 'agregar' && (
        <MetodoPagoModal modo="agregar" abierto onCerrar={() => setModal(null)} onAgregar={guardarNuevo} />
      )}
      {modal?.modo === 'editar' && (
        <MetodoPagoModal modo="editar" metodo={modal.metodo} abierto onCerrar={() => setModal(null)} onEditar={editarExpiracion} />
      )}
    </div>
  )
}
