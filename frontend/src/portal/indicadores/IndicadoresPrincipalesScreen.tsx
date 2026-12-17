import { useState } from 'react'
import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { ArrowLeft, ArrowRight, Droplet, Gauge, Plus, ShieldCheck, Trash2, TrendingUp } from 'lucide-react'
import type { CompanyFinancialIndicatorCatalogItem } from '@/api/public'
import type { FactorIndicador } from '@/portal/types'
import { usePortalData } from '@/portal/PortalDataContext'
import { formulaLegible } from './formula-legible'
import { DESCRIPCION_INDICADOR } from './descripciones'
import { Card } from '@/portal/components/Card'
import { useIndicadoresPrincipales } from './useIndicadoresPrincipales'
import { FACTOR_LABEL, FACTORES } from './viz-model'
import { Migas } from '@/portal/components/Migas'
import { useCatalogoIndicadores } from './useCatalogoIndicadores'

const UNIDAD_LABEL: Record<string, string> = {
  RATIO: 'Razón (veces)',
  PORCENTAJE: 'Porcentaje',
  VECES: 'Veces',
  DIAS: 'Días',
}
const FACTOR_ICON = { LIQUIDEZ: Droplet, SOLVENCIA: ShieldCheck, GESTION: Gauge, RENTABILIDAD: TrendingUp } as const
const SPRING = { type: 'spring', duration: 0.32, bounce: 0.12 } as const
type IndicadorSeleccionado = CompanyFinancialIndicatorCatalogItem & { noDisponible?: boolean }

function unidadLabel(unidad: string | null): string {
  if (!unidad) return 'Unidad no especificada'
  return UNIDAD_LABEL[unidad] ?? unidad
}

export function IndicadoresPrincipalesScreen() {
  const { empresaActiva } = usePortalData()
  const principales = useIndicadoresPrincipales()
  const catalogo = useCatalogoIndicadores()
  const reducir = useReducedMotion()
  // `null` = sin editar: se muestra lo guardado; al tocar algo pasa a ser un borrador local.
  const [borrador, setBorrador] = useState<{ empresaId: string; codigos: string[] } | null>(null)
  const [mensaje, setMensaje] = useState('')
  const [guardando, setGuardando] = useState(false)
  const seleccion = borrador?.empresaId === empresaActiva.id ? borrador.codigos : principales.codigos
  const indicadoresPorCodigo = new Map(catalogo.indicadores.map((indicador) => [indicador.codigo, indicador]))
  const indicadoresSeleccionados: IndicadorSeleccionado[] = seleccion.map((codigo) =>
    indicadoresPorCodigo.get(codigo) ?? {
      codigo,
      factor: 'LIQUIDEZ',
      nombre: 'Indicador no disponible',
      descripcion: 'Ya no está publicado para el sector actual. Quítalo y elige otro indicador.',
      formula: '',
      unidad: null,
      version_formula: '',
      umbral_bueno: null,
      umbral_regular: null,
      mejor_si_mayor: null,
      es_principal: false,
      noDisponible: true,
    },
  )
  const setSeleccion = (actualizar: (actual: string[]) => string[]) =>
    setBorrador({ empresaId: empresaActiva.id, codigos: actualizar(seleccion) })

  const agregar = (codigo: string) => {
    if (seleccion.includes(codigo) || seleccion.length >= 4) return
    setSeleccion((s) => [...s, codigo])
    setMensaje('')
  }

  const quitar = (codigo: string) => {
    setSeleccion((s) => s.filter((c) => c !== codigo))
    setMensaje('')
  }

  const mover = (index: number, paso: -1 | 1) => {
    const destino = index + paso
    if (destino < 0 || destino >= seleccion.length) return
    setSeleccion((s) => {
      const copia = [...s]
      const actual = copia[index]
      copia[index] = copia[destino]
      copia[destino] = actual
      return copia
    })
    setMensaje('')
  }

  const guardar = async () => {
    if (seleccion.length !== 4) {
      setMensaje('Elige exactamente cuatro indicadores.')
      return
    }
    setGuardando(true)
    setMensaje('')
    try {
      await principales.guardar(seleccion)
      setBorrador(null)
      setMensaje('Guardado.')
    } catch (error) {
      setMensaje(error instanceof Error ? error.message : 'No pudimos guardar. Intenta nuevamente.')
    } finally {
      setGuardando(false)
    }
  }

  const transicion = reducir ? { duration: 0 } : SPRING
  const slotsVacios = Array.from({ length: Math.max(0, 4 - seleccion.length) }, (_, i) => seleccion.length + i + 1)

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Migas etiqueta="Indicadores" actual="Indicadores principales" to="/app/indicadores" />
        <h1 className="mt-1.5 text-[28px] font-bold leading-tight">Indicadores principales</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">Elige exactamente cuatro indicadores. Se guardan por empresa.</p>
      </div>

      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold">Seleccionados</h2>
        <p className="mt-1 text-[13px] text-ink-500">Aparecen en este orden en Indicadores. Usa las flechas para reordenar.</p>
        <ol className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          <AnimatePresence initial={false} mode="popLayout">
            {indicadoresSeleccionados.map((ind, index) => {
              const codigo = ind.codigo
              return (
                <m.li
                  key={codigo}
                  layout
                  initial={reducir ? false : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: reducir ? 1 : 0.96 }}
                  transition={transicion}
                  className="relative flex min-h-[176px] flex-col gap-2.5 rounded-xl border border-line bg-card p-4 shadow-[var(--shadow-card)]"
                >
                  {(() => {
                    const Icono = FACTOR_ICON[ind.factor]
                    return (
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <span className="num grid h-7 w-7 place-items-center rounded-full bg-navy-600 text-[13px] font-bold text-white">{index + 1}</span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-navy-100 px-2 py-0.5 text-[12px] font-semibold text-navy-700">
                            <Icono className="h-3.5 w-3.5" aria-hidden="true" />
                            {FACTOR_LABEL[ind.factor]}
                          </span>
                        </span>

                      </div>
                    )
                  })()}
                  <p className="text-[15px] font-semibold leading-snug text-ink-900">{ind.nombre}</p>
                  <p className="text-[12.5px] leading-snug text-ink-500">
                    {ind.noDisponible
                      ? ind.descripcion
                      : DESCRIPCION_INDICADOR[ind.codigo] ?? ind.descripcion ?? 'Indicador financiero del sector.'}
                    {' · '}{ind.codigo}
                  </p>
                  {!ind.noDisponible && (
                    <details className="text-[11px] text-ink-500">
                      <summary className="cursor-pointer font-medium">Regla usada · v{ind.version_formula}</summary>
                      <span className="mt-1 block break-words">Fórmula: {formulaLegible(ind.formula) || 'No disponible'}</span>
                      <span className="block">Unidad: {unidadLabel(ind.unidad)}</span>
                      <span className="block">
                        Referencia del semáforo: {ind.umbral_bueno === null || ind.umbral_regular === null || ind.mejor_si_mayor === null
                          ? 'no disponible'
                          : `${ind.mejor_si_mayor ? 'saludable desde' : 'saludable hasta'} ${ind.umbral_bueno}; ${ind.mejor_si_mayor ? 'riesgo bajo' : 'riesgo sobre'} ${ind.umbral_regular}`}
                      </span>
                    </details>
                  )}
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-line/70 pt-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] font-medium text-ink-500">Mover</span>
                      <button type="button" onClick={() => mover(index, -1)} disabled={index === 0} aria-label={`Mover ${ind.nombre} antes`} title="Mover una posición a la izquierda" className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-700 transition-[background-color,transform] duration-[var(--dur-fast)] enabled:hover:bg-surface enabled:active:scale-[0.97] disabled:opacity-35">
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => mover(index, 1)} disabled={index === seleccion.length - 1} aria-label={`Mover ${ind.nombre} después`} title="Mover una posición a la derecha" className="grid h-8 w-8 place-items-center rounded-lg border border-line text-ink-700 transition-[background-color,transform] duration-[var(--dur-fast)] enabled:hover:bg-surface enabled:active:scale-[0.97] disabled:opacity-35">
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => quitar(codigo)}
                      aria-label="Quitar indicador"
                      title={`Quitar ${ind.nombre}`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line px-2 text-[12px] font-semibold text-ink-700 transition-[background-color,color,border-color,transform] duration-[var(--dur-fast)] hover:border-destructive/40 hover:bg-danger-soft hover:text-destructive active:scale-[0.97]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Quitar
                    </button>
                  </div>
                </m.li>
              )
            })}
            {slotsVacios.map((n) => (
              <m.li key={`libre-${n}`} layout transition={transicion} className="grid min-h-[176px] place-items-center rounded-xl border border-dashed border-line bg-surface/60 p-4">
                <span className="text-[13px] text-ink-500">Posición {n} libre</span>
              </m.li>
            ))}
          </AnimatePresence>
        </ol>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-3.5">
          <p role="status" className="text-[13px] text-ink-500">
            {mensaje || (principales.error ? 'No pudimos cargar tu selección guardada; se muestran los indicadores por defecto.' : '')}
          </p>
          <button
            type="button"
            onClick={() => void guardar()}
            disabled={guardando || principales.cargando || catalogo.cargando || catalogo.error || principales.soloLectura}
            className="min-h-11 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white transition-transform duration-[var(--dur-fast)] active:scale-[0.97] disabled:opacity-60"
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </Card>

      <Card as="section" padding="lg">
        <h2 className="text-[16px] font-semibold">Indicadores disponibles para tu sector</h2>
        {catalogo.error && (
          <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-brand/40 bg-amber-brand/10 p-3 text-sm text-ink-900">
            <span>No pudimos cargar los indicadores de tu sector.</span>
            <button type="button" onClick={catalogo.reintentar} className="font-semibold underline">Reintentar</button>
          </div>
        )}
        {catalogo.cargando ? (
          <p role="status" className="mt-3 text-sm text-ink-500">Cargando los indicadores disponibles…</p>
        ) : catalogo.indicadores.length === 0 ? (
          <p className="mt-3 text-sm text-ink-500">No hay indicadores publicados para este sector.</p>
        ) : FACTORES.map((factor: FactorIndicador) => (
          <div key={factor} className="mt-4">
            <h3 className="text-[13px] font-semibold uppercase tracking-wide text-ink-500">{FACTOR_LABEL[factor]}</h3>
            <ul className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {catalogo.indicadores.filter((ind) => ind.factor === factor).map((ind) => {
                const seleccionado = seleccion.includes(ind.codigo)
                const deshabilitado = seleccionado || seleccion.length >= 4
                return (
                  <li
                    key={ind.codigo}
                    className={`flex flex-col gap-1.5 rounded-lg border p-3.5 transition-colors duration-[var(--dur-fast)] ${seleccionado ? 'border-navy-500 bg-navy-100/40' : 'border-line bg-card'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[14px] font-semibold leading-tight text-ink-900">{ind.nombre}</p>
                      <span className="font-mono text-[11px] text-ink-500">{ind.codigo}</span>
                    </div>
                    <p className="text-[13px] leading-snug text-ink-700">
                      {DESCRIPCION_INDICADOR[ind.codigo] ?? ind.descripcion ?? 'Indicador financiero disponible para tu sector.'}
                    </p>
                    <span className="text-[12px] text-ink-500">{unidadLabel(ind.unidad)}</span>
                    <details className="text-[11px] text-ink-500">
                      <summary className="cursor-pointer font-medium">Regla de cálculo · v{ind.version_formula}</summary>
                      <span className="mt-1 block break-words">Fórmula: {formulaLegible(ind.formula) || 'No disponible'}</span>
                      <span className="block">
                        Referencia del semáforo: {ind.umbral_bueno === null || ind.umbral_regular === null || ind.mejor_si_mayor === null
                          ? 'no disponible'
                          : `${ind.mejor_si_mayor ? 'saludable desde' : 'saludable hasta'} ${ind.umbral_bueno}; ${ind.mejor_si_mayor ? 'riesgo bajo' : 'riesgo sobre'} ${ind.umbral_regular}`}
                      </span>
                    </details>
                    <button
                      type="button"
                      onClick={() => agregar(ind.codigo)}
                      disabled={deshabilitado}
                      className="mt-auto inline-flex min-h-9 w-fit items-center gap-1 rounded-lg border border-line bg-card px-3 text-[13px] font-semibold text-navy-700 transition-[background-color,transform] duration-[var(--dur-fast)] hover:bg-surface active:scale-[0.97] disabled:opacity-50"
                    >
                      {!seleccionado && <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                      {seleccionado ? 'Agregado' : 'Agregar'}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </Card>
    </section>
  )
}
