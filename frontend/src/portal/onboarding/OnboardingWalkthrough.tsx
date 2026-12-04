import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, Compass, Minus, X } from 'lucide-react'
import { completeCompanyTour } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { PASOS_TOUR_EMPRESA, indicePasoDeRuta } from './pasos-tour'
import { useExploracionTour } from './exploracion'

/**
 * Recorrido por módulos del modo Tour.
 *
 * Una tarjeta pequeña (no bloquea la pantalla) explica el módulo en el que estás. "Ver la pantalla"
 * la minimiza a un botón flotante y te deja usar el módulo; un clic en ese botón la vuelve a abrir.
 * La tarjeta se abre sola la primera vez que entras a cada módulo durante la sesión.
 * En el primer ingreso (PENDIENTE_TOUR) el recorrido termina en "Elegir un plan".
 */
export function OnboardingWalkthrough() {
  const { user, updateUser } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const exploracion = useExploracionTour()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const query = new URLSearchParams(location.search)
  const estado = user?.role === 'EMPRESA' ? user.onboardingState : undefined
  const firstTour = estado === 'PENDIENTE_TOUR'
  const replay = estado === 'PENDIENTE_PLAN' && (exploracion.explorando || query.get('tour') === '1')
  const activo = firstTour || replay
  const pedidoPorUrl = query.get('walkthrough') !== null
  const indice = indicePasoDeRuta(location.pathname)
  const paso = indice >= 0 ? PASOS_TOUR_EMPRESA[indice]! : null
  const yaVisto = paso ? exploracion.vistos.includes(paso.path) : true

  // Abre la tarjeta al pedirla por URL ("Modo Tour", "Continuar recorrido") o al llegar por
  // primera vez a un módulo en esta sesión; después respeta si la minimizaste.
  useEffect(() => {
    if (!activo) return
    if (pedidoPorUrl) exploracion.abrirPanel()
    else if (paso && !yaVisto) exploracion.abrirPanel()
    // Fuera de los módulos del recorrido (Configuración, subpantallas) queda solo el botón flotante.
    else if (!paso) exploracion.minimizarPanel()
    if (paso && !yaVisto) exploracion.marcarVisto(paso.path)
    // `exploracion` cambia de identidad en cada lectura; basta con reaccionar a la ruta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, location.pathname, pedidoPorUrl, paso, yaVisto])

  if (!activo || location.pathname === '/app/onboarding/plan') return null

  const total = PASOS_TOUR_EMPRESA.length
  const irAlPaso = (i: number) => {
    const destino = PASOS_TOUR_EMPRESA[Math.max(0, Math.min(total - 1, i))]!
    exploracion.activar()
    navigate(firstTour ? `${destino.path}?walkthrough=first` : destino.path)
  }

  async function elegirPlan() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await completeCompanyTour()
      updateUser({ onboardingState: 'PENDIENTE_PLAN' })
      exploracion.activar('minimizado')
      navigate('/app/onboarding/plan', { replace: true })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar el avance. Intenta nuevamente.')
    } finally {
      setBusy(false)
    }
  }

  const salirDelTour = () => {
    navigate('/app/onboarding/plan')
    exploracion.salir()
  }

  if (exploracion.panel === 'minimizado') {
    return (
      <button
        type="button"
        onClick={() => exploracion.abrirPanel()}
        className="fixed bottom-5 right-5 z-[90] inline-flex min-h-12 items-center gap-2 rounded-full bg-navy-600 py-2 pl-3 pr-4 text-[13.5px] font-semibold text-white shadow-[var(--shadow-float)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 focus-visible:ring-offset-2"
      >
        <Compass className="size-4.5" aria-hidden="true" />
        {paso ? `Recorrido · ${paso.titulo}` : 'Volver al recorrido'}
      </button>
    )
  }

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby="tour-title"
      className="fixed bottom-5 right-5 z-[90] w-[min(24rem,calc(100vw-2.5rem))] rounded-2xl border border-line bg-card p-5 text-ink-900 shadow-[var(--shadow-float)]"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-700">
          <Compass className="size-4" aria-hidden="true" />
          {paso ? `Recorrido · módulo ${indice + 1} de ${total}` : 'Recorrido por SAFE'}
        </span>
        <button
          type="button"
          onClick={() => exploracion.minimizarPanel()}
          aria-label="Minimizar el recorrido"
          title="Minimizar"
          className="grid size-8 place-items-center rounded-lg text-ink-700 hover:bg-surface"
        >
          <Minus className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* Saltar a cualquier módulo: el recorrido no obliga a ir en orden. */}
      <ol className="mt-3 flex gap-1.5" aria-label="Módulos del recorrido">
        {PASOS_TOUR_EMPRESA.map((p, i) => (
          <li key={p.path} className="flex-1">
            <button
              type="button"
              onClick={() => irAlPaso(i)}
              aria-label={`Ir a ${p.titulo}`}
              aria-current={i === indice ? 'step' : undefined}
              className={`block h-1.5 w-full rounded-full transition-colors ${i === indice ? 'bg-navy-600' : exploracion.vistos.includes(p.path) ? 'bg-navy-500/45' : 'bg-surface hover:bg-ink-500/30'}`}
            />
          </li>
        ))}
      </ol>

      {paso ? (
        <>
          <h2 id="tour-title" className="mt-4 text-[17px] font-semibold leading-snug">{paso.titulo}</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-700">{paso.texto}</p>
          <ul className="mt-3 flex flex-col gap-1.5">
            {paso.puntos.map((punto) => (
              <li key={punto} className="flex gap-2 text-[13px] leading-snug text-ink-700">
                <Check className="mt-0.5 size-3.5 shrink-0 text-navy-600" aria-hidden="true" />
                {punto}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <h2 id="tour-title" className="mt-4 text-[17px] font-semibold leading-snug">Sigues en el modo Tour</h2>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-700">
            Esta pantalla no es parte del recorrido. Elige un módulo arriba para continuar.
          </p>
        </>
      )}

      {error && <p role="alert" className="mt-3 text-[13px] font-semibold text-destructive">{error}</p>}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => exploracion.minimizarPanel()}
          className="min-h-10 rounded-lg border border-line px-3.5 text-[13px] font-semibold text-ink-700 hover:bg-surface"
        >
          Ver la pantalla
        </button>
        <div className="flex gap-2">
          {indice > 0 && (
            <button
              type="button"
              onClick={() => irAlPaso(indice - 1)}
              aria-label="Módulo anterior"
              className="grid min-h-10 w-10 place-items-center rounded-lg border border-line text-ink-700 hover:bg-surface"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
            </button>
          )}
          {indice < total - 1 ? (
            <button
              type="button"
              onClick={() => irAlPaso(indice + 1)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-navy-600 px-4 text-[13px] font-semibold text-white hover:bg-navy-700"
            >
              {indice < 0 ? 'Empezar' : 'Siguiente'} <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          ) : firstTour ? (
            <button
              type="button"
              onClick={() => void elegirPlan()}
              disabled={busy}
              className="min-h-10 rounded-lg bg-navy-600 px-4 text-[13px] font-semibold text-white hover:bg-navy-700"
            >
              {busy ? 'Guardando…' : 'Elegir un plan'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/app/onboarding/plan')}
              className="min-h-10 rounded-lg bg-navy-600 px-4 text-[13px] font-semibold text-white hover:bg-navy-700"
            >
              Escoger mi plan
            </button>
          )}
        </div>
      </div>

      {replay && (
        <button
          type="button"
          onClick={salirDelTour}
          className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-semibold text-ink-700 hover:text-ink-900"
        >
          <X className="size-3.5" aria-hidden="true" /> Salir del modo Tour
        </button>
      )}
    </section>
  )
}
