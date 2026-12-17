import { useMemo, useState } from 'react'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { usePortalData } from '@/portal/PortalDataContext'
import type { FactorIndicador, IndicadorCalculado, SemaforoIndicador } from '@/portal/types'
import { calcularIndicadores } from '@/portal/financiero/calculo'
import { formatPeriodo, periodoEsElegible } from '@/portal/financiero/formato'
import { DataTable, Sparkline, formatDelta, formatValor, type DataTableColumna } from '@/portal/viz'
import { SemaforoChip } from '@/portal/viz/charts/SemaforoChip'
import { SEMAFORO_META } from '@/portal/viz/charts/semaforo-meta'
import { FACTOR_LABEL, indicadorDesdeSnapshot, mismaDefinicionIndicador, numeroDe, umbralesDe, unidadViz } from './viz-model'
import { formulaLegible } from './formula-legible'
import { MiniBullet } from './MiniBullet'
import { Migas } from '@/portal/components/Migas'
import { BarraVista } from '@/portal/vista/BarraVista'
import { useVista } from '@/portal/vista/useVista'
import { useVistaFinanciera } from '@/portal/vista/useVistaFinanciera'
import { deltaDe, notaDe, type Vista } from '@/portal/vista/periodos'
import { AYUDA_INDICADORES } from './ayudas-vistas'
import { cargarHistorialIndicadores, cargarIndicadores, cargarRegistrosIndicadores } from './useConsultaIndicadores'
import { useConsultaEmpresa } from '@/portal/useConsultaEmpresa'

const SEMAFOROS: SemaforoIndicador[] = ['ROJO', 'AMARILLO', 'VERDE', 'NO_DISPONIBLE', 'NO_INTERPRETABLE']
const RANGO_SEMAFORO: Record<SemaforoIndicador, number> = { ROJO: 0, AMARILLO: 1, VERDE: 2, NO_DISPONIBLE: 3, NO_INTERPRETABLE: 4 }
type Fila = IndicadorCalculado & { disponible: boolean }

export function TodosIndicadoresScreen() {
  const { empresaActiva, registrosFinancieros, companyContextLoading, companyContextUnavailable, isReadOnlyTour } = usePortalData()
  const [busqueda, setBusqueda] = useState('')
  const [factorFiltro, setFactorFiltro] = useState<'todos' | FactorIndicador>('todos')
  const [semaforoFiltro, setSemaforoFiltro] = useState<'todos' | SemaforoIndicador>('todos')
  const empresaId = empresaActiva.id
  const empresaHabilitada = !isReadOnlyTour && !companyContextLoading && !companyContextUnavailable
  const consultaRegistros = useConsultaEmpresa(empresaHabilitada, cargarRegistrosIndicadores, empresaId)
  const registros = consultaRegistros.datos ?? registrosFinancieros[empresaId] ?? []
  const registro = [...registros]
    .filter((r) => r.estado === 'VIGENTE' && r.cierreCompleto !== false && periodoEsElegible(r.periodo, r.periodoCerrado))
    .sort((a, b) => b.periodo.localeCompare(a.periodo))[0]
  const registroId = registro?.id ?? ''
  const consultaIndicadores = useConsultaEmpresa(
    empresaHabilitada && /^[0-9a-f-]{36}$/i.test(registroId),
    cargarIndicadores, empresaId, registroId,
  )
  const consultaHistorial = useConsultaEmpresa(
    empresaHabilitada && Boolean(registroId), cargarHistorialIndicadores, empresaId,
  )
  const persistidos = consultaIndicadores.datos
  const [vistaElegida, setVista] = useVista()
  const vista: Vista = isReadOnlyTour ? 'MES' : vistaElegida
  const mensual = vista === 'MES'
  const consultaVista = useVistaFinanciera(
    empresaHabilitada && consultaRegistros.datos !== null, empresaId, vista, registro?.periodo,
  )
  const datosVista = consultaVista.datos

  const indicadores = useMemo(() => {
    if (!registro) return []
    const locales = calcularIndicadores(registro)
    if (isReadOnlyTour) return locales
    if (!persistidos) {
      return locales.map((item) => ({
        ...item,
        valor: null,
        valorFormateado: 'Sin dato',
        semaforo: 'NO_DISPONIBLE' as const,
      }))
    }
    return persistidos.map(indicadorDesdeSnapshot)
  }, [registro, persistidos, isReadOnlyTour])

  // Memoize filtrados with stable indicadores reference (MUST be unconditional, before early return)
  const filtrados = useMemo(() => {
    const q = busqueda.toLowerCase()
    return indicadores.filter((i) => {
      if (factorFiltro !== 'todos' && i.factor !== factorFiltro) return false
      if (semaforoFiltro !== 'todos' && i.semaforo !== semaforoFiltro) return false
      return !q || i.nombre.toLowerCase().includes(q) || i.codigo.toLowerCase().includes(q)
    })
  }, [indicadores, factorFiltro, semaforoFiltro, busqueda])

  // Early return for empty state - now safe because all hooks have already run
  if (!registro) {
    return (
      <section className="flex flex-col gap-4">
        <Migas etiqueta="Indicadores" actual="Todos los indicadores" to="/app/indicadores" />
        <h1 className="text-[28px] font-bold leading-tight">Todos los indicadores</h1>
        {consultaRegistros.error ? (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <span>No pudimos cargar los periodos guardados.</span>
            <button type="button" onClick={() => consultaRegistros.reintentar()} className="font-semibold underline">Reintentar</button>
          </div>
        ) : (
          <p className="text-[14px] text-ink-700">{empresaActiva.nombre} todavía no tiene periodos vigentes.</p>
        )}
      </section>
    )
  }

  const indicadoresActuales = persistidos !== null

  const filasHistorial = (consultaHistorial.datos ?? [])
    .filter((r) => r.estado === 'VIGENTE').sort((x, y) => x.periodo.localeCompare(y.periodo)).slice(-8)
  const filaGuardada = (codigo: string) => persistidos?.find((r) => r.codigo === codigo)
  const filaVista = (codigo: string) => datosVista?.indicadores.find((r) => r.codigo === codigo)
  const valorVisible = (i: Fila): number | null =>
    mensual ? (i.disponible ? i.valor : null) : numeroDe(filaVista(i.codigo)?.actual)
  const serie = (codigo: string) => {
    const referencia = filaGuardada(codigo)
    return filasHistorial.map((record) => {
      const snapshot = record.indicadores.find((item) => item.codigo === codigo)
      if (!referencia || !snapshot || !mismaDefinicionIndicador(referencia, snapshot)) return null
      return numeroDe(snapshot.valor)
    })
  }

  const columnas: DataTableColumna<Fila>[] = [
    {
      id: 'nombre',
      titulo: 'Indicador',
      valorOrden: (i) => i.nombre,
      render: (i) => {
        const snapshot = filaGuardada(i.codigo)
        const thresholds = umbralesDe(i.codigo, snapshot)
        return (
          <span className="block min-w-[180px]">
            <span className="block font-semibold text-ink-900">{i.nombre}</span>
            <span className="text-[12px] text-ink-500">{FACTOR_LABEL[i.factor]}</span>
            {snapshot && (
              <details className="mt-1 text-[11px] text-ink-500">
                <summary className="cursor-pointer font-medium">Regla usada · v{snapshot.version_formula}</summary>
                <span className="mt-1 block break-words">Fórmula: {formulaLegible(snapshot.formula) || 'No disponible en el historial'}</span>
                <span className="block">
                  Referencia del semáforo: {thresholds
                    ? `${thresholds.mejorSiMayor ? 'saludable desde' : 'saludable hasta'} ${thresholds.bueno}; ${thresholds.mejorSiMayor ? 'riesgo bajo' : 'riesgo sobre'} ${thresholds.regular}`
                    : 'no disponible en este cierre'}
                </span>
                <span className="block">Corte: {snapshot.fecha_corte ? formatPeriodo(snapshot.fecha_corte) : 'no disponible'}</span>
              </details>
            )}
          </span>
        )
      },
    },
    {
      id: 'valor',
      titulo: 'Valor',
      alinear: 'fin',
      valorOrden: valorVisible,
      render: (i) => <span className="num whitespace-nowrap font-semibold text-ink-900">{formatValor(valorVisible(i), unidadViz(i.unidad))}</span>,
    },
    ...(isReadOnlyTour ? [] : [{
      id: 'variacion',
      titulo: 'Vs. año anterior',
      alinear: 'fin' as const,
      valorOrden: (i: Fila) => numeroDe(filaVista(i.codigo)?.variacion_porcentual),
      render: (i: Fila) => {
        const fila = filaVista(i.codigo)
        const delta = fila && datosVista
          ? deltaDe(fila.variacion, fila.variacion_porcentual, fila.mejor_si_mayor, datosVista.referencia)
          : null
        if (!delta) return <span className="text-ink-500">—</span>
        const tono = delta.favorable === null ? 'text-ink-700' : delta.favorable ? 'text-emerald-deep' : 'text-destructive'
        return <span className={`num whitespace-nowrap font-semibold ${tono}`}>{formatDelta(delta, unidadViz(i.unidad))}</span>
      },
    }]),
    ...(!mensual ? [] : [{
      id: 'posicion',
      titulo: 'Posición en el semáforo',
      render: (i: Fila) => (
        <MiniBullet
          valor={i.disponible ? i.valor : null}
          umbrales={umbralesDe(i.codigo, filaGuardada(i.codigo))}
          etiqueta={`${i.nombre}: ${i.disponible ? i.valorFormateado : i.semaforo === 'NO_INTERPRETABLE' ? 'no interpretable' : 'sin dato'}`}
        />
      ),
    }]),
    {
      id: 'semaforo',
      titulo: 'Estado',
      valorOrden: (i) => RANGO_SEMAFORO[i.semaforo],
      render: (i) => <SemaforoChip semaforo={i.semaforo} />,
    },
    {
      id: 'tendencia',
      titulo: 'Tendencia',
      render: (i) => <div className="w-24"><Sparkline valores={serie(i.codigo)} ariaLabel={`Tendencia de ${i.nombre}`} /></div>,
    },
  ]

  return (
    <section className="flex flex-col gap-5">
      <div>
        <Migas etiqueta="Indicadores" actual="Todos los indicadores" to="/app/indicadores" />
        <div className="mt-1.5 flex items-center gap-1.5">
          <h1 className="text-[28px] font-bold leading-tight">Todos los indicadores</h1>
          <AyudaInfo tema="Todos los indicadores" texto={AYUDA_INDICADORES.todos} />
        </div>
        <p className="mt-1.5 text-[14.5px] text-ink-700">Solo indicadores en fase MVP. {formatPeriodo(registro.periodo)}</p>
      </div>

      {consultaIndicadores.error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <span>Los valores visibles son provisionales porque no pudimos cargar los resultados guardados.</span>
          <button type="button" onClick={() => consultaIndicadores.reintentar()} className="font-semibold underline">Reintentar</button>
        </div>
      ) : !indicadoresActuales ? (
        <p role="status" className="text-sm text-ink-500">Cargando resultados financieros guardados…</p>
      ) : (
        <p className="text-sm text-ink-500">{mensual
          ? 'Los indicadores y semáforos corresponden al cálculo guardado al confirmar el periodo.'
          : `Semáforo según el cierre de ${formatPeriodo(registro.periodo).toLowerCase()}.`}</p>
      )}

      {!isReadOnlyTour && (
        <BarraVista vista={vista} onCambio={setVista} nota={datosVista && notaDe(datosVista)} error={consultaVista.error} onReintentar={consultaVista.reintentar} />
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <label className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">Buscar</label>
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Nombre o código"
            className="min-h-10 w-full rounded-md border border-line bg-card px-2.5 text-[13px]"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-[11.5px] font-semibold text-ink-500">Factor</label>
          <select
            value={factorFiltro}
            onChange={(e) => setFactorFiltro(e.target.value as typeof factorFiltro)}
            className="min-h-10 rounded-md border border-line bg-card px-2.5 text-[13px]"
          >
            <option value="todos">Todos</option>
            <option value="LIQUIDEZ">Liquidez</option>
            <option value="SOLVENCIA">Solvencia</option>
            <option value="GESTION">Gestión</option>
            <option value="RENTABILIDAD">Rentabilidad</option>
          </select>
        </div>
      </div>

      <div role="group" aria-label="Filtrar por semáforo" className="flex flex-wrap gap-2">
        {(['todos', ...SEMAFOROS] as const).map((k) => {
          const activo = semaforoFiltro === k
          const total = k === 'todos' ? indicadores.length : indicadores.filter((i) => i.semaforo === k).length
          return (
            <button
              key={k}
              type="button"
              aria-pressed={activo}
              onClick={() => setSemaforoFiltro(k)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-[background-color,color,transform] duration-[var(--dur-fast)] ease-[var(--ease-out-strong)] active:scale-[0.97] ${activo ? 'border-navy-600 bg-navy-600 text-white' : 'border-line bg-card text-ink-700 hover:bg-surface'}`}
            >
              {k !== 'todos' && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${SEMAFORO_META[k].marca}`} />}
              {k === 'todos' ? 'Todos' : SEMAFORO_META[k].etiqueta}
              <span className={`num ${activo ? 'text-white/80' : 'text-ink-500'}`}>{total}</span>
            </button>
          )
        })}
      </div>

      <section className="rounded-xl border border-line bg-card p-2 sm:p-3">
        <DataTable
          caption={`Indicadores de ${formatPeriodo(registro.periodo)}`}
          columnas={columnas}
          filas={filtrados.map((i) => ({ ...i, disponible: i.semaforo !== 'NO_DISPONIBLE' && i.semaforo !== 'NO_INTERPRETABLE' }))}
          claveFila={(i) => i.codigo}
          ordenInicial={{ columna: 'semaforo', direccion: 'asc' }}
          vacio="Ningún indicador coincide con los filtros."
        />
      </section>
    </section>
  )
}
