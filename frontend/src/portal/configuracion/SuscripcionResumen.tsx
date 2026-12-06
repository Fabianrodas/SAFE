import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiRequestError, getMySubscription, type MySubscription } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui/button'
import { Card } from '@/portal/components/Card'
import { formatFecha } from '@/portal/obligaciones/formato'
import { PLANES_INICIO_MOCK } from '@/portal/onboarding/planes-mock'

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'lista'; suscripcion: MySubscription }
  | { tipo: 'sin-suscripcion' }
  | { tipo: 'error' }

/** Plan y renovación reales de la cuenta (antes eran datos de ejemplo fijos). */
export function SuscripcionResumen({ modoTour }: { modoTour: boolean }) {
  const navigate = useNavigate()
  const { user } = useAuth()
  const planSimulado = !modoTour && user?.role === 'EMPRESA' ? user.onboardingPlanCode : undefined
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [intento, setIntento] = useState(0)
  const [mensajeTour, setMensajeTour] = useState('')

  useEffect(() => {
    if (modoTour || planSimulado) return
    let vigente = true
    getMySubscription()
      .then((suscripcion) => { if (vigente) setEstado({ tipo: 'lista', suscripcion }) })
      .catch((error: unknown) => {
        if (!vigente) return
        setEstado(
          error instanceof ApiRequestError && error.code === 'SUBSCRIPTION_NOT_FOUND'
            ? { tipo: 'sin-suscripcion' }
            : { tipo: 'error' },
        )
      })
    return () => { vigente = false }
  }, [modoTour, planSimulado, intento])

  const etiqueta = 'text-[11.5px] font-semibold uppercase tracking-wide text-ink-500'
  const valor = 'mt-1 text-[13.5px] text-ink-900'

  let contenido
  if (modoTour) {
    contenido = <p className="mt-3.5 text-sm text-ink-600">En modo Tour no hay una suscripción asociada a la cuenta.</p>
  } else if (planSimulado) {
    const plan = PLANES_INICIO_MOCK.find((item) => item.codigo === planSimulado)
    contenido = (
      <div className="mt-3.5 space-y-2 text-sm text-ink-700">
        <p className="font-semibold text-ink-900">Plan {plan?.nombre ?? planSimulado} · inicio simulado</p>
        <p>La compra simulada no crea cobros, renovaciones ni métodos de pago reales. Todos los módulos de Empresa están habilitados.</p>
      </div>
    )
  } else if (estado.tipo === 'cargando') {
    contenido = <p role="status" className="mt-3.5 text-sm text-ink-600">Consultando suscripción…</p>
  } else if (estado.tipo === 'error') {
    contenido = (
      <div role="alert" className="mt-3.5 flex flex-wrap items-center gap-2.5 text-sm text-red-700">
        <span>No pudimos consultar tu suscripción.</span>
        <Button variant="outline" size="sm" onClick={() => { setEstado({ tipo: 'cargando' }); setIntento((n) => n + 1) }}>
          Reintentar
        </Button>
      </div>
    )
  } else if (estado.tipo === 'sin-suscripcion') {
    contenido = <p className="mt-3.5 text-sm text-ink-700">Sin suscripción activa</p>
  } else {
    const { suscripcion } = estado
    contenido = (
      <dl className="mt-3.5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div>
          <dt className={etiqueta}>Plan actual</dt>
          <dd className={valor}>{suscripcion.plan.nombre}</dd>
        </div>
        <div>
          <dt className={etiqueta}>Siguiente renovación</dt>
          <dd className={valor}>
            {suscripcion.proxima_renovacion
              ? formatFecha(suscripcion.proxima_renovacion.slice(0, 10))
              : 'Sin renovación programada'}
          </dd>
        </div>
      </dl>
    )
  }

  return (
    <Card as="section" padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[16px] font-semibold text-ink-900">Suscripción</h2>
        <Button variant="outline" onClick={() => modoTour ? setMensajeTour('No disponible en modo Tour.') : navigate('/app/plan')}>
          Administrar plan
        </Button>
      </div>
      {contenido}
      {mensajeTour && <p role="status" className="mt-2 text-sm text-ink-700">{mensajeTour}</p>}
    </Card>
  )
}
