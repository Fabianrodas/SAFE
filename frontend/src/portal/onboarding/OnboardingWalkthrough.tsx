import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { completeCompanyTour } from '@/api/public'
import { useAuth } from '@/auth/AuthContext'
import { PASOS_TOUR_EMPRESA } from './pasos-tour'

export function OnboardingWalkthrough() {
  const { user, updateUser } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const query = new URLSearchParams(location.search)
  const firstTour = user?.role === 'EMPRESA' && user.onboardingState === 'PENDIENTE_TOUR'
  const replay = user?.role === 'EMPRESA' && user.onboardingState === 'PENDIENTE_PLAN' && query.get('tour') === '1'
  const active = Boolean((firstTour && query.get('walkthrough') === 'first') || (replay && query.get('walkthrough') === '1'))
  if (!active) return null

  const parsedStep = Number.parseInt(query.get('step') ?? '0', 10)
  const stepIndex = Number.isFinite(parsedStep)
    ? Math.max(0, Math.min(PASOS_TOUR_EMPRESA.length - 1, parsedStep))
    : 0
  const step = PASOS_TOUR_EMPRESA[stepIndex]!

  function irAlPaso(index: number) {
    const next = Math.max(0, Math.min(PASOS_TOUR_EMPRESA.length - 1, index))
    const params = new URLSearchParams()
    params.set('walkthrough', firstTour ? 'first' : '1')
    if (!firstTour) params.set('tour', '1')
    params.set('step', String(next))
    navigate(`${PASOS_TOUR_EMPRESA[next]!.path}?${params.toString()}`)
  }

  async function finalizar() {
    if (busy) return
    if (!firstTour) {
      navigate('/app/dashboard?tour=1&browse=1', { replace: true })
      return
    }
    setBusy(true)
    setError('')
    try {
      await completeCompanyTour()
      updateUser({ onboardingState: 'PENDIENTE_PLAN' })
      navigate('/app/onboarding/plan', { replace: true })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos guardar el avance. Intenta nuevamente.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-navy-950/75 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <section className="w-full max-w-xl rounded-2xl border border-line bg-card p-6 text-ink-900 shadow-2xl sm:p-8">
        <div className="flex items-center justify-between gap-3 text-sm font-semibold text-ink-600">
          <span>Recorrido por SAFE</span>
          <span>Paso {stepIndex + 1} de {PASOS_TOUR_EMPRESA.length}</span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface" aria-hidden="true">
          <div className="h-full rounded-full bg-emerald-500 transition-[width]" style={{ width: `${((stepIndex + 1) / PASOS_TOUR_EMPRESA.length) * 100}%` }} />
        </div>
        <p className="mt-7 text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Conoce cada espacio</p>
        <h2 id="tour-title" className="mt-2 text-2xl font-bold">{step.titulo}</h2>
        <p className="mt-3 text-base leading-relaxed text-ink-700">{step.texto}</p>
        {error && <p role="alert" className="mt-4 text-sm font-semibold text-destructive">{error}</p>}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button type="button" onClick={() => irAlPaso(stepIndex - 1)} disabled={stepIndex === 0 || busy} className="min-h-11 rounded-lg border border-line px-4 font-semibold text-ink-700 disabled:opacity-45">Atrás</button>
            {!firstTour && <button type="button" onClick={() => navigate('/app/dashboard?tour=1&browse=1', { replace: true })} className="min-h-11 rounded-lg px-3 font-semibold text-ink-600 hover:bg-surface">Omitir</button>}
          </div>
          {stepIndex < PASOS_TOUR_EMPRESA.length - 1 ? (
            <button type="button" onClick={() => irAlPaso(stepIndex + 1)} disabled={busy} className="min-h-11 rounded-lg bg-navy-700 px-5 font-semibold text-white hover:bg-navy-800">Siguiente</button>
          ) : (
            <button type="button" onClick={() => void finalizar()} disabled={busy} className="min-h-11 rounded-lg bg-navy-700 px-5 font-semibold text-white hover:bg-navy-800">
              {busy ? 'Guardando…' : firstTour ? 'Elegir un plan' : 'Volver a SAFE'}
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
