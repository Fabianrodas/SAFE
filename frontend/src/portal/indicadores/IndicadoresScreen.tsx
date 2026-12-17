import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { usePortalData } from '@/portal/PortalDataContext'
import { useIndicadoresPrincipales } from './useIndicadoresPrincipales'
import type { FactorIndicador } from '@/portal/types'
import { calcularIndicadores } from '@/portal/financiero/calculo'
import { formatPeriodo } from '@/portal/financiero/formato'
import { vigentesPorPeriodo } from '@/portal/financiero/viz-model'
import { BulletIndicator, SmallMultiples } from '@/portal/viz'
import { SeverityIcon } from '@/portal/components/SeverityIcon'
import { Card } from '@/portal/components/Card'
import { SaludFinancieraCard } from './SaludFinancieraCard'
import { indicadorDesdeSnapshot, mismaDefinicionIndicador, numeroDe, umbralesDe, unidadViz } from './viz-model'
import { BarraVista } from '@/portal/vista/BarraVista'
import { useVista } from '@/portal/vista/useVista'
import { useVistaFinanciera } from '@/portal/vista/useVistaFinanciera'
import { notaDe, textoRango, type Vista } from '@/portal/vista/periodos'
import { formulaLegible } from './formula-legible'
import { AYUDA_INDICADORES } from './ayudas-vistas'
import { cargarDiagnostico, cargarHistorialIndicadores, cargarIndicadores, cargarRegistrosIndicadores } from './useConsultaIndicadores'
import { useConsultaEmpresa } from '@/portal/useConsultaEmpresa'

const ESPECIALIDAD_POR_FACTOR: Record<FactorIndicador, string> = {
  LIQUIDEZ: 'Contador',
  SOLVENCIA: 'Asesor financiero',
  GESTION: 'Contador',
  RENTABILIDAD: 'Asesor financiero',
}

export function IndicadoresScreen() {
  const navigate = useNavigate()
  const {
    empresaActiva,
    registrosFinancieros,
    companyContextLoading,
    companyContextUnavailable,
    isReadOnlyTour,
    tourData,
  } = usePortalData()
  const { codigos: codigosPrincipales } = useIndicadoresPrincipales()

  const empresaId = empresaActiva.id
  const empresaHabilitada = !isReadOnlyTour && !companyContextLoading && !companyContextUnavailable
  const consultaRegistros = useConsultaEmpresa(empresaHabilitada, cargarRegistrosIndicadores, empresaId)
  const consultaHistorial = useConsultaEmpresa(
    empresaHabilitada, cargarHistorialIndicadores, empresaId,
  )
  const registros = consultaRegistros.datos ?? registrosFinancieros[empresaId] ?? []
  const elegibles = vigentesPorPeriodo(registros)

  const [periodoId, setPeriodoId] = useState(elegibles[0]?.id ?? '')
  const registro = elegibles.find((r) => r.id === periodoId) ?? elegibles[0]
  const registroId = registro?.id ?? ''
  const consultaIndicadores = useConsultaEmpresa(
    empresaHabilitada && /^[0-9a-f-]{36}$/i.test(registroId),
    cargarIndicadores, empresaId, registroId,
  )
  const [vistaElegida, setVista] = useVista()
  const vista: Vista = isReadOnlyTour ? 'MES' : vistaElegida
  const mensual = vista === 'MES'
  const consultaVista = useVistaFinanciera(
    empresaHabilitada && consultaRegistros.datos !== null, empresaId, vista, registro?.periodo,
  )
  const consultaDiagnostico = useConsultaEmpresa(
    empresaHabilitada && Boolean(registroId), cargarDiagnostico, empresaId,
  )

  if (!registro) {
    return (
      <section className="flex flex-col gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Indicadores financieros</h1>
          {consultaRegistros.error ? (
            <div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-brand/40 bg-amber-brand/10 p-3 text-sm text-ink-900">
              <span>No pudimos cargar los periodos financieros.</span>
              <button type="button" onClick={() => consultaRegistros.reintentar()} className="font-semibold underline">
                Reintentar
              </button>
            </div>
          ) : (
            <p className="mt-1.5 text-[14.5px] text-ink-700">
              {empresaActiva.nombre} todavía no tiene periodos financieros cargados.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => navigate('/app/financiero/nuevo')}
          className="min-h-11 w-fit rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white"
        >
          Nueva carga financiera
        </button>
      </section>
    )
  }

  const indicadoresLocales = calcularIndicadores(registro)
  const persistedRows = consultaIndicadores.datos
  const indicadoresTour = isReadOnlyTour
    ? indicadoresLocales
    : indicadoresLocales.map((item) => ({
        ...item,
        valor: null,
        valorFormateado: 'Sin dato',
        semaforo: 'NO_DISPONIBLE' as const,
      }))
  const indicadores = isReadOnlyTour
    ? indicadoresTour
    : persistedRows !== null && persistedRows !== undefined
    ? persistedRows.map(indicadorDesdeSnapshot)
    : indicadoresTour
  const principales = codigosPrincipales
    .map((codigo) => indicadores.find((i) => i.codigo === codigo))
    .filter((i): i is NonNullable<typeof i> => Boolean(i))

  const filaPersistida = (codigo: string) => persistedRows?.find((row) => row.codigo === codigo)
  const datosVista = consultaVista.datos
  const filaVista = (codigo: string) => datosVista?.indicadores.find((row) => row.codigo === codigo)
  const valorAnterior = (codigo: string): number | null => {
    const fila = filaVista(codigo)
    return fila?.comparable ? numeroDe(fila.anterior) : null
  }
  const diagnosticoVisible = isReadOnlyTour
    ? tourData?.diagnosticoDeIndicadores(empresaActiva.id, registro.periodo, indicadores) ?? null
    : consultaDiagnostico.datos
  const historial = (consultaHistorial.datos ?? [])
    .filter((r) => r.estado === 'VIGENTE').sort((x, y) => x.periodo.localeCompare(y.periodo))
  const periodosHistorial = historial.map((r) => r.periodo)
  const rojos = indicadores.filter((i) => i.semaforo === 'ROJO')
  const amarillos = indicadores.filter((i) => i.semaforo === 'AMARILLO').slice(0, 3)
  const irAMarketplace = () => navigate('/app/marketplace')

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Indicadores financieros</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">Periodo analizado: {formatPeriodo(registro.periodo)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-card pl-3 pr-1 text-[13px] text-ink-500 focus-within:ring-2 focus-within:ring-navy-500/40">
            Periodo
            <select
              value={registro.id}
              onChange={(e) => setPeriodoId(e.target.value)}
              className="min-h-10 cursor-pointer bg-transparent pr-1 text-[13.5px] font-semibold text-ink-900 focus:outline-none"
            >
              {elegibles.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatPeriodo(r.periodo)} (v{r.version})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => navigate('/app/indicadores/comparar')}
            className="min-h-11 rounded-lg border border-line bg-card px-3.5 text-[13.5px] font-semibold text-ink-700"
          >
            Comparar periodos
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/indicadores/principales')}
            className="min-h-11 rounded-lg border border-line bg-card px-3.5 text-[13.5px] font-semibold text-ink-700 transition-colors hover:bg-surface"
          >
            Cambiar indicadores principales
          </button>
        </div>
      </div>

      {(consultaRegistros.error || consultaHistorial.error || consultaIndicadores.error) && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-brand/40 bg-amber-brand/10 p-3 text-sm text-ink-900">
          <span>{consultaRegistros.error
            ? 'No pudimos cargar los registros guardados. La vista local es provisional.'
            : consultaHistorial.error
              ? 'No pudimos cargar el historial de indicadores guardados.'
              : 'No pudimos verificar los indicadores guardados. Los valores visibles son una vista provisional.'}</span>
          <button
            type="button"
            onClick={() => consultaRegistros.error
              ? consultaRegistros.reintentar()
              : consultaHistorial.error
                ? consultaHistorial.reintentar()
                : consultaIndicadores.reintentar()}
            className="font-semibold underline"
          >
            Reintentar
          </button>
        </div>
      )}

      <SaludFinancieraCard
        diagnostico={diagnosticoVisible}
        cargando={!isReadOnlyTour && diagnosticoVisible === null && !consultaDiagnostico.error}
        error={!isReadOnlyTour && consultaDiagnostico.error}
        onReintentar={() => consultaDiagnostico.reintentar()}
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[18px] font-semibold">Indicadores principales</h2>
          <AyudaInfo tema="Indicadores principales" texto={AYUDA_INDICADORES.principales} />
        </div>
        <button type="button" onClick={() => navigate('/app/indicadores/todos')} className="min-h-10 text-[13px] font-semibold text-navy-600">
          Ver todos los indicadores
        </button>
      </div>

      {!isReadOnlyTour && (
        <div className="-mt-2 flex flex-col gap-2">
          <BarraVista vista={vista} onCambio={setVista} nota={datosVista && notaDe(datosVista)} error={consultaVista.error} onReintentar={consultaVista.reintentar} />
          {!mensual && <p className="text-[12.5px] text-ink-500">Semáforo según el cierre de {formatPeriodo(registro.periodo).toLowerCase()}.</p>}
        </div>
      )}

      <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {principales.map((i) => (
          <li key={i.codigo} className="flex flex-col gap-1">
            <BulletIndicator
              codigo={i.codigo}
              nombre={i.nombre}
              valor={mensual ? (i.semaforo === 'NO_DISPONIBLE' ? null : i.valor) : numeroDe(filaVista(i.codigo)?.actual)}
              unidad={unidadViz(i.unidad)}
              semaforo={i.semaforo}
              umbrales={mensual ? umbralesDe(i.codigo, filaPersistida(i.codigo)) : null}
              anterior={valorAnterior(i.codigo)}
              referencia={datosVista ? textoRango(datosVista.referencia.desde, datosVista.referencia.hasta) : undefined}
              mejorSiMayor={filaVista(i.codigo)?.mejor_si_mayor}
            />
            {filaPersistida(i.codigo) && (
              <details className="rounded-lg px-2 py-1 text-[11px] text-ink-500">
                <summary className="cursor-pointer font-medium">
                  Regla usada · v{filaPersistida(i.codigo)?.version_formula}
                </summary>
                <p className="mt-1 break-words">Fórmula: {formulaLegible(filaPersistida(i.codigo)?.formula ?? '') || 'No disponible en el historial'}</p>
                <p>
                  Referencia del semáforo: {umbralesDe(i.codigo, filaPersistida(i.codigo))
                    ? 'la guardada con este cierre'
                    : 'no disponible para este cierre'}
                </p>
                <p>
                  Corte: {filaPersistida(i.codigo)?.fecha_corte
                    ? formatPeriodo(filaPersistida(i.codigo)!.fecha_corte!)
                    : 'no disponible'}
                </p>
              </details>
            )}
          </li>
        ))}
      </ul>

      <section aria-labelledby="historico-titulo" className="flex flex-col gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 id="historico-titulo" className="text-[18px] font-semibold">Evolución de los indicadores principales</h2>
            <AyudaInfo tema="Evolución de los indicadores" texto={AYUDA_INDICADORES.evolucion} />
          </div>
          <p className="mt-0.5 text-[13px] text-ink-500">Cada gráfico usa su propia escala. Pasa el cursor o usa las flechas para ver cada periodo.</p>
        </div>
        {isReadOnlyTour ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] text-ink-500">El historial guardado no está disponible en el modo demostración.</p>
        ) : consultaHistorial.cargando ? (
          <p role="status" className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-[13px] text-ink-500">Cargando historial…</p>
        ) : (
          <SmallMultiples
            columnas={principales.length >= 4 ? 4 : 3}
            periodos={periodosHistorial}
            items={principales.map((i) => ({
              codigo: i.codigo,
              nombre: i.nombre,
              unidad: unidadViz(i.unidad),
              valores: historial.map((r) => {
                const referencia = filaPersistida(i.codigo)
                const snapshot = r.indicadores.find((x) => x.codigo === i.codigo)
                return referencia && snapshot && mismaDefinicionIndicador(referencia, snapshot)
                  ? numeroDe(snapshot.valor)
                  : null
              }),
            }))}
          />
        )}
      </section>

      <Card as="section" padding="lg" aria-labelledby="atender-titulo">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <h2 id="atender-titulo" className="text-[16px] font-semibold">Qué atender</h2>
              <AyudaInfo tema="Alertas financieras" texto={AYUDA_INDICADORES.alertas} />
            </div>
            <p className="mt-0.5 text-[13px] text-ink-500">Fuera del rango saludable primero; después, los que están cerca del límite.</p>
          </div>
          {(rojos.length > 0 || amarillos.length > 0) && (
            <div className="flex items-center gap-1.5 text-[12px] font-semibold">
              <span className="rounded-full bg-destructive/12 px-2.5 py-1 text-destructive">{rojos.length} en riesgo</span>
              <span className="rounded-full bg-amber-brand/15 px-2.5 py-1 text-amber-deep dark:text-amber-brand">{amarillos.length} para vigilar</span>
              <AyudaInfo tema="Recomendaciones" texto={AYUDA_INDICADORES.recomendaciones} />
            </div>
          )}
        </div>
        <ul className="mt-3 grid grid-cols-1 gap-2 lg:grid-cols-2 lg:[&>li:last-child:nth-child(odd)]:col-span-2">
          {rojos.length === 0 && amarillos.length === 0 ? (
            <li className="text-[13px] text-ink-500 lg:col-span-2">Sin alertas ni recomendaciones para este periodo.</li>
          ) : (
            <>
              {rojos.map((i) => (
                <Fila key={i.codigo} nivel="alta" nombre={i.nombre} detalle={`en ${i.valorFormateado}: fuera del rango saludable.`} accion={`Buscar ${ESPECIALIDAD_POR_FACTOR[i.factor].toLowerCase()}`} onAccion={irAMarketplace} />
              ))}
              {amarillos.map((i) => (
                <Fila key={i.codigo} nivel="media" nombre={i.nombre} detalle={`en ${i.valorFormateado}: cerca del límite.`} accion="Buscar profesional" onAccion={irAMarketplace} />
              ))}
            </>
          )}
        </ul>
      </Card>
    </section>
  )
}

function Fila({ nivel, nombre, detalle, accion, onAccion }: { nivel: 'alta' | 'media'; nombre: string; detalle: string; accion: string; onAccion: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-line/70 bg-surface/60 px-3 py-2.5">
      <SeverityIcon nivel={nivel} />
      <p className="min-w-0 flex-1 text-[13px] leading-snug text-ink-900">
        <span className="font-semibold">{nombre}</span> {detalle}
      </p>
      <button
        type="button"
        onClick={onAccion}
        className="shrink-0 rounded-md px-2 py-1.5 text-[12.5px] font-semibold text-navy-600 transition-colors duration-[var(--dur-fast)] hover:bg-navy-100"
      >
        {accion}
      </button>
    </li>
  )
}
