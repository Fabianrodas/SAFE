import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { usePortalData } from '@/portal/PortalDataContext'
import { formatPeriodo, formatUSD } from '@/portal/financiero/formato'
import { obligacionPorCodigo } from './catalogo'
import { diasHasta, estadoObligacion, hoyObligaciones, novenoDigito } from './calculo'
import { ESTADO_OBLIGACION_BADGE, ESTADO_OBLIGACION_LABEL } from './estado-estilo'
import { capitalizar, formatDias, formatFecha } from './formato'
import { ConfigurarRecordatorioDialog } from './ConfigurarRecordatorioDialog'
import { DesactivarRecordatorioDialog } from './DesactivarRecordatorioDialog'
import { Card } from '@/portal/components/Card'
import { TrendChart } from '@/portal/viz'
import { ContadorDias } from './ContadorDias'

export function DetalleObligacionScreen() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const {
    empresaActiva,
    obligacionesEmpresa,
    serverOwnedCompanyIds,
    obligationsLoading,
    obligationsError,
    refreshCompanyObligations,
    marcarObligacionCumplida,
    activarRecordatorioObligacion,
    desactivarRecordatorioObligacion,
  } = usePortalData()
  const [configurarAbierto, setConfigurarAbierto] = useState(false)
  const [desactivarAbierto, setDesactivarAbierto] = useState(false)
  const [marcandoCumplida, setMarcandoCumplida] = useState(false)
  const [errorCumplimiento, setErrorCumplimiento] = useState<string | null>(null)
  const [confirmacionCumplimiento, setConfirmacionCumplimiento] = useState<string | null>(null)
  const esEmpresaPersistida = serverOwnedCompanyIds.has(empresaActiva.id)
  const solicitudDetalleRef = useRef<string | null>(null)
  useEffect(() => {
    const yaCargada = (obligacionesEmpresa[empresaActiva.id] ?? []).some((item) => item.id === id)
    if (!esEmpresaPersistida || !id || yaCargada || obligationsLoading) return
    const requestKey = `${empresaActiva.id}:${id}`
    if (solicitudDetalleRef.current === requestKey) return
    solicitudDetalleRef.current = requestKey
    void refreshCompanyObligations(empresaActiva.id)
  }, [empresaActiva.id, esEmpresaPersistida, id, obligationsError, obligationsLoading, obligacionesEmpresa, refreshCompanyObligations])

  const obligaciones = obligacionesEmpresa[empresaActiva.id] ?? []
  const obligacion = obligaciones.find((o) => o.id === id)

  const completarObligacion = async () => {
    if (!obligacion) return
    setMarcandoCumplida(true)
    setErrorCumplimiento(null)
    setConfirmacionCumplimiento(null)
    try {
      const resultado = await marcarObligacionCumplida(empresaActiva.id, obligacion.id)
      setConfirmacionCumplimiento(resultado?.mensaje ?? 'El cumplimiento se registró en esta vista de demostración.')
    } catch (error) {
      setErrorCumplimiento(error instanceof Error ? error.message : 'No pudimos registrar el cumplimiento.')
    } finally {
      setMarcandoCumplida(false)
    }
  }

  if (!obligacion) {
    if (esEmpresaPersistida && obligationsLoading) {
      return <p role="status" className="text-[14px] text-ink-700">Cargando detalle de la obligación…</p>
    }
    return (
      <section className="flex flex-col gap-4">
        {obligationsError && <p role="alert" className="text-[14px] text-red-700">{obligationsError}</p>}
        {esEmpresaPersistida && obligationsError && (
          <button type="button" onClick={() => void refreshCompanyObligations(empresaActiva.id)} className="min-h-10 w-fit font-semibold text-navy-700 underline">
            Reintentar carga
          </button>
        )}
        <p className="text-[14px] text-ink-700">No se encontró esa obligación.</p>
        <button
          type="button"
          onClick={() => navigate('/app/obligaciones')}
          className="min-h-11 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700"
        >
          Volver a Obligaciones tributarias
        </button>
      </section>
    )
  }

  const catalogo = obligacionPorCodigo(obligacion.obligacionCodigo)
  const nombreBase = catalogo?.nombre ?? obligacion.obligacionCodigo
  const titulo = `${nombreBase} — ${formatPeriodo(obligacion.periodo)}`
  const hoy = hoyObligaciones(esEmpresaPersistida)
  const estado = estadoObligacion(obligacion, hoy)
  const dias = diasHasta(obligacion.fechaLimite, hoy)
  const historial = obligaciones
    .filter((o) => o.obligacionCodigo === obligacion.obligacionCodigo && o.montoEstimado !== undefined)
    .sort((a, b) => a.periodo.localeCompare(b.periodo))
    .slice(-12)
  const tonoCuenta = estado === 'VENCIDA' ? 'text-destructive' : estado === 'PROXIMA' ? 'text-amber-deep' : 'text-ink-900'
  const puedeCumplir = estado !== 'CUMPLIDA' && estado !== 'NO_APLICA'

  const grupos = [
    {
      titulo: 'Información general',
      items: [
        { label: 'Categoría', valor: catalogo ? capitalizar(catalogo.categoria) : '—' },
        { label: 'Institución', valor: catalogo?.institucion ?? '—' },
        { label: 'Periodicidad', valor: catalogo ? capitalizar(catalogo.periodicidad) : '—' },
        { label: 'Formulario', valor: catalogo?.formulario ?? '—' },
        { label: 'Usa noveno dígito', valor: catalogo?.usaNovenoDigito ? 'Sí' : 'No' },
      ],
    },
    {
      titulo: 'Periodo y fecha límite',
      items: [
        { label: 'Periodo', valor: formatPeriodo(obligacion.periodo) },
        { label: 'Fecha límite', valor: formatFecha(obligacion.fechaLimite) },
        {
          label: dias < 0 ? 'Vencida hace' : 'Días restantes',
          valor: formatDias(dias),
        },
        ...(catalogo?.usaNovenoDigito
          ? [{ label: 'Noveno dígito del RUC aplicado', valor: String(novenoDigito(empresaActiva.ruc)) }]
          : []),
      ],
    },
    {
      titulo: 'Monto',
      items: [
        { label: 'Base de cálculo', valor: obligacion.baseCalculo !== undefined ? formatUSD(obligacion.baseCalculo) : '—' },
        {
          label: 'Monto estimado',
          valor: catalogo?.permiteMontoEstimado && obligacion.montoEstimado !== undefined ? formatUSD(obligacion.montoEstimado) : 'No aplica',
        },
      ],
    },
    {
      titulo: 'Estado y recordatorio',
      items: [
        { label: 'Estado', valor: ESTADO_OBLIGACION_LABEL[estado] },
        { label: 'Fecha de cumplimiento', valor: obligacion.fechaCumplimiento ? formatFecha(obligacion.fechaCumplimiento) : '—' },
        {
          label: 'Recordatorio activo',
          valor: obligacion.recordatorioActivo
            ? `Sí · ${obligacion.diasAnticipacion ?? 7} días antes`
            : 'No',
        },
        { label: 'Notas', valor: obligacion.notas ?? '—' },
      ],
    },
  ]

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <button
            type="button"
            onClick={() => navigate('/app/obligaciones')}
            className="flex items-center gap-1.5 text-[13px] font-semibold text-navy-500"
          >
            ← Obligaciones tributarias
          </button>
          <h1 className="mt-1.5 text-[26px] font-bold leading-tight">{titulo}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <span className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${ESTADO_OBLIGACION_BADGE[estado]}`}>
              {ESTADO_OBLIGACION_LABEL[estado]}
            </span>
            <span className="text-[13px] text-ink-500">{catalogo?.formulario}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {puedeCumplir && (
            <button
              type="button"
              onClick={() => void completarObligacion()}
              disabled={marcandoCumplida}
              className="min-h-11 rounded-lg bg-navy-600 px-4 text-[13.5px] font-semibold text-white"
            >
              {marcandoCumplida ? 'Registrando…' : 'Marcar como cumplida'}
            </button>
          )}
          {puedeCumplir && (
            <button
              type="button"
              onClick={() => (obligacion.recordatorioActivo ? setDesactivarAbierto(true) : setConfigurarAbierto(true))}
              aria-pressed={obligacion.recordatorioActivo}
              className={`min-h-11 rounded-lg border px-4 text-[13.5px] font-semibold ${
                obligacion.recordatorioActivo
                  ? 'border-navy-500/30 bg-navy-100 text-navy-700'
                  : 'border-line bg-card text-ink-700'
              }`}
            >
              {obligacion.recordatorioActivo
                ? `Recordatorio activado · ${obligacion.diasAnticipacion ?? 7}d antes`
                : 'Configurar recordatorio'}
            </button>
          )}
        </div>
      </div>

      {errorCumplimiento && <p role="alert" className="text-[13px] text-red-700">{errorCumplimiento}</p>}
      {confirmacionCumplimiento && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-900">
          {confirmacionCumplimiento} SAFE no verifica la recepción ni aceptación de esta obligación por el SRI.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Card as="section" padding="lg" aria-labelledby="cuenta-regresiva" className="flex flex-col justify-center gap-1">
          <h2 id="cuenta-regresiva" className="text-[13px] font-semibold text-ink-500">
            {estado === 'CUMPLIDA' ? 'Cumplida' : dias < 0 ? 'Vencida hace' : dias === 0 ? 'Vence' : 'Vence en'}
          </h2>
          <p className={`font-display text-[40px] font-semibold leading-none ${tonoCuenta}`}>
            {estado === 'CUMPLIDA'
              ? (obligacion.fechaCumplimiento ? formatFecha(obligacion.fechaCumplimiento) : '—')
              : dias === 0 ? 'Hoy' : <ContadorDias dias={Math.abs(dias)} />}
          </p>
          <p className="mt-1 text-[13px] text-ink-700">Fecha límite: {formatFecha(obligacion.fechaLimite)}</p>
          {obligacion.notas && <p className="mt-2 text-[12px] leading-relaxed text-ink-500">{obligacion.notas}</p>}
        </Card>
        {historial.length >= 2 ? (
          <TrendChart
            titulo="Monto estimado por periodo"
            descripcion={`${catalogo?.formulario ?? nombreBase} · últimos ${historial.length} periodos`}
            periodos={historial.map((o) => o.periodo)}
            series={[{ id: 'monto', nombre: 'Monto estimado', color: 'series-2', valores: historial.map((o) => o.montoEstimado ?? null) }]}
            unidad="MONEDA"
            forma="barras"
            alto={180}
          />
        ) : (
          <Card as="section" padding="lg" className="flex flex-col justify-center">
            <h2 className="text-[16px] font-semibold">Monto estimado por periodo</h2>
            <p className="mt-1 text-[13px] text-ink-500">El historial aparece cuando esta obligación tenga montos en dos periodos o más.</p>
          </Card>
        )}
      </div>

      {grupos.map((g) => (
        <Card as="section" key={g.titulo} padding="lg">
          <h2 className="text-[16px] font-semibold">{g.titulo}</h2>
          <dl className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {g.items.map((i) => (
              <div key={i.label} className="min-w-0">
                <dt className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-500">{i.label}</dt>
                <dd className="mt-1 text-[13.5px] leading-snug">{i.valor}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ))}

      <ConfigurarRecordatorioDialog
        abierto={configurarAbierto}
        valorInicial={obligacion.diasAnticipacion}
        onCerrar={() => setConfigurarAbierto(false)}
        onGuardar={(dias) => activarRecordatorioObligacion(empresaActiva.id, obligacion.id, dias)}
      />
      <DesactivarRecordatorioDialog
        abierto={desactivarAbierto}
        onCerrar={() => setDesactivarAbierto(false)}
        onConfirmar={() => desactivarRecordatorioObligacion(empresaActiva.id, obligacion.id)}
      />
    </section>
  )
}
