import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { usePortalData } from '@/portal/PortalDataContext'
import { formatPeriodoRango, formatUSD } from '@/portal/financiero/formato'
import { obligacionPorCodigo } from './catalogo'
import { diasHasta, estadoObligacion, hoyObligaciones, novenoDigito } from './calculo'
import { ESTADO_OBLIGACION_BADGE, ESTADO_OBLIGACION_LABEL } from './estado-estilo'
import { capitalizar, formatDias, formatFecha, mensajeAjusteFecha } from './formato'
import { ConfigurarRecordatorioDialog } from './ConfigurarRecordatorioDialog'
import { DesactivarRecordatorioDialog } from './DesactivarRecordatorioDialog'
import { ResumenObligacion } from './ResumenObligacion'
import { Migas } from '@/portal/components/Migas'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_OBLIGACIONES } from './ayudas-campos'

export function DetalleObligacionScreen() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const {
    empresaActiva,
    obligacionesEmpresa,
    serverOwnedCompanyIds,
    obligationsLoading,
    obligationsError,
    refreshCompanyObligation,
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
    void refreshCompanyObligation(empresaActiva.id, id)
  }, [empresaActiva.id, esEmpresaPersistida, id, obligationsError, obligationsLoading, obligacionesEmpresa, refreshCompanyObligation])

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
          <button type="button" onClick={() => id && void refreshCompanyObligation(empresaActiva.id, id)} className="min-h-10 w-fit font-semibold text-navy-700 underline">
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
  const periodoFiscal = formatPeriodoRango(obligacion.periodo, obligacion.periodoHasta)
  const titulo = `${nombreBase} — ${periodoFiscal}`
  const hoy = hoyObligaciones(esEmpresaPersistida)
  const estado = estadoObligacion(obligacion, hoy)
  const dias = diasHasta(obligacion.fechaLimite, hoy)
  const fechaLimiteValidada = obligacion.estadoCalculo !== 'LEGACY_SIN_VERSION'
  const historial = obligaciones
    .filter((o) => o.obligacionCodigo === obligacion.obligacionCodigo && o.montoEstimado !== undefined)
    .sort((a, b) => a.periodo.localeCompare(b.periodo))
    .slice(-12)
  const puedeCumplir = estado !== 'CUMPLIDA' && estado !== 'NO_APLICA'

  const grupos = [
    {
      titulo: 'Información general',
      items: [
        { label: 'Categoría', valor: catalogo ? capitalizar(catalogo.categoria) : '—' },
        { label: 'Institución', valor: catalogo?.institucion ?? '—' },
        {
          label: 'Periodicidad',
          valor: obligacion.periodicidadAplicada
            ? capitalizar(obligacion.periodicidadAplicada)
            : catalogo ? capitalizar(catalogo.periodicidad) : '—',
        },
        { label: 'Formulario', valor: catalogo?.formulario ?? '—' },
        { label: 'Usa noveno dígito', valor: catalogo?.usaNovenoDigito ? 'Sí' : 'No' },
      ],
    },
    {
      titulo: 'Periodo y fecha límite',
      items: [
        { label: 'Periodo fiscal', valor: periodoFiscal },
        { label: 'Fecha límite', valor: formatFecha(obligacion.fechaLimite) },
        ...(obligacion.fechaCalculada && obligacion.fechaCalculada !== obligacion.fechaLimite
          ? [{ label: 'Fecha antes del ajuste', valor: formatFecha(obligacion.fechaCalculada) }]
          : []),
        ...(obligacion.versionFeriados
          ? [{ label: 'Calendario aplicado', valor: obligacion.versionFeriados }]
          : []),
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
          valor: !fechaLimiteValidada
            ? 'No · fecha por validar'
            : obligacion.recordatorioActivo
              ? `Sí · ${obligacion.diasAnticipacion ?? 7} días antes`
              : 'No',
        },
      ],
    },
  ]

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3.5">
        <div>
          <Migas etiqueta="Obligaciones tributarias" actual="Detalle de obligación" to="/app/obligaciones" />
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
          {puedeCumplir && fechaLimiteValidada && (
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

      {obligacion.notas && <p className="-mt-2 text-[13px] text-ink-500">{obligacion.notas}</p>}
      {obligacion.motivoAjuste && (
        <p role="note" className="-mt-2 rounded-lg border border-line bg-card px-3.5 py-3 text-[13px] text-ink-700">
          {mensajeAjusteFecha(obligacion.motivoAjuste)}
        </p>
      )}
      {obligacion.estadoCalculo === 'LEGACY_SIN_VERSION' && (
        <p role="note" className="-mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-3 text-[13px] text-amber-900">
          Este registro se creó antes de guardar la versión del calendario tributario; no podemos confirmar la fuente de su fecha. No programamos avisos hasta validar la fecha.
        </p>
      )}
      {obligacion.retiradaPerfilEn && (
        <p role="note" className="-mt-2 rounded-lg border border-line bg-surface px-3.5 py-3 text-[13px] text-ink-700">
          Esta obligación se retiró del calendario el {formatFecha(obligacion.retiradaPerfilEn)} porque el perfil confirmado dejó de cumplir sus condiciones. Se conserva aquí para mantener el historial y no cuenta como pendiente.
        </p>
      )}

      <ResumenObligacion obligacion={obligacion} estado={estado} hoy={hoy} anterior={historial[historial.findIndex((o) => o.id === obligacion.id) - 1]} />

      <section aria-label="Ficha de la obligación" className="grid grid-cols-1 gap-x-8 gap-y-5 rounded-xl border border-line bg-card p-5 md:grid-cols-2 xl:grid-cols-4">
        {grupos.map((g) => (
          <div key={g.titulo} className="min-w-0">
            <h2 className="text-[12px] font-semibold uppercase tracking-wide text-ink-500">{g.titulo}</h2>
            <dl className="mt-2 flex flex-col divide-y divide-line/60">
              {g.items.map((i) => (
                <div key={i.label} className="flex items-baseline justify-between gap-3 py-1.5">
                  <dt className="flex items-center gap-1.5 text-[13px] text-ink-500">
                    {i.label}
                    {i.label.includes('Noveno dígito') && <AyudaInfo tema="Noveno dígito del RUC" texto={AYUDA_OBLIGACIONES.novenoDigito} />}
                    {i.label === 'Base de cálculo' && <AyudaInfo tema="Base de cálculo" texto="Es el valor de referencia sobre el que se estima el monto de esta obligación." />}
                    {i.label === 'Monto estimado' && <AyudaInfo tema="Monto estimado" texto={AYUDA_OBLIGACIONES.monto} />}
                  </dt>
                  <dd className="text-right text-[13px] font-semibold leading-snug text-ink-900">{i.valor}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>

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
