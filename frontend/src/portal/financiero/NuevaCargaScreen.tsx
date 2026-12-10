import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, CircleCheck, Sparkles, TriangleAlert } from 'lucide-react'
import {
  confirmCompanyFinancialRecord,
  getCompanyFinancialDraft,
  getMyFinancialInputSchema,
  saveCompanyFinancialDraft,
  type FinancialInputSchema,
  getMyFinancialRecords,
} from '@/api/public'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { usePortalData } from '@/portal/PortalDataContext'
import type { RegistroFinanciero } from '@/portal/types'
import { activoTotal, BALANCE_TOLERANCE_USD, balanceCuadrado, descuadreBalance, pasivoTotal, patrimonio, utilidadNeta } from './calculo'
import { formatPeriodo, formatUSD, mesActualEcuador, periodoEsElegible, periodoEstaCerrado, ultimoMesCerrado } from './formato'
import {
  camposPorEsquema,
  crearRegistroVacio,
  registroDesdeBorrador,
  valoresDesdeRegistro,
  PASOS,
  type CampoDefinicion,
  type CampoFinancieroKey,
  type WizardStep,
} from './wizard-steps'
import { Card } from '@/portal/components/Card'
import { AyudaInfo } from '@/portal/components/AyudaInfo'
import { AYUDA_CAMPO } from './ayudas-campos'

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

const SELECT_PERIODO_CLASS =
  'h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-ink-900 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40 focus-visible:border-navy-500'

const CODIGOS_MOVIMIENTO_SIN_ACTIVIDAD = new Set([
  'INGRESOS_OPERACIONALES', 'OTROS_INGRESOS', 'COSTO_VENTAS', 'GASTOS_ADMINISTRACION',
  'GASTOS_VENTAS', 'OTROS_GASTOS_OPERACIONALES', 'GASTOS_FINANCIEROS', 'IMPUESTO_RENTA',
  'FLUJO_OPERACION', 'FLUJO_INVERSION', 'FLUJO_FINANCIAMIENTO', 'COMPRAS_PERIODO',
  'CAPEX', 'DEPRECIACION', 'COSTO_LABORAL', 'GASTO_ID', 'UNIDADES_VENDIDAS',
])

function validarPaso(
  paso: WizardStep,
  draft: RegistroFinanciero,
  camposPorPaso: ReturnType<typeof camposPorEsquema>,
): Record<string, string> {
  const errores: Record<string, string> = {}
  if (paso === 1) {
    if (!draft.periodo) errores.periodo = 'Selecciona el periodo.'
    return errores
  }
  if (paso === 10) return errores
  const campos = camposPorPaso[paso as 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9] ?? []
  for (const campo of campos) {
    const codigo = campo.codigo ?? campo.key
    const raw = draft.valores?.[codigo]
      ?? (!draft.valores ? String(draft[campo.key]) : '')
    if (campo.obligatorio && raw.trim() === '') {
      errores[codigo] = `${campo.label} es obligatorio.`
      continue
    }
    if (raw.trim() === '') continue
    if (campo.tipoDato === 'TEXTO') {
      if (campo.maxLength && raw.length > campo.maxLength) {
        errores[codigo] = `${campo.label} admite hasta ${campo.maxLength} caracteres.`
      }
      continue
    }
    const valor = Number(raw)
    if (!Number.isFinite(valor)) {
      errores[codigo] = `${campo.label} debe ser un número válido.`
    } else if (typeof campo.min === 'number' && valor < campo.min) {
      errores[codigo] = `${campo.label} no puede ser menor a ${campo.min}.`
    } else if (typeof campo.max === 'number' && valor > campo.max) {
      errores[codigo] = `${campo.label} no puede ser mayor a ${campo.max}.`
    } else if (campo.tipoDato === 'ENTERO' && !Number.isInteger(valor)) {
      errores[codigo] = `${campo.label} debe ser un número entero.`
    }
  }
  return errores
}

function CamposPaso({
  campos,
  draft,
  errores,
  onChange,
}: {
  campos: CampoDefinicion[]
  draft: RegistroFinanciero
  errores: Record<string, string>
  onChange: (campo: CampoDefinicion, value: string) => void
}) {
  return (
    <div className="mt-4 grid grid-cols-1 gap-4.5 sm:grid-cols-2">
      {campos.map((campo) => (
        <div key={campo.codigo ?? campo.key}>
          {(() => {
            const codigo = campo.codigo ?? campo.key
            const valor = draft.valores?.[codigo]
              ?? (!draft.valores && typeof draft[campo.key] === 'number' ? String(draft[campo.key]) : '')
            const esTexto = campo.tipoDato === 'TEXTO'
            const step = campo.tipoDato === 'ENTERO' ? '1' : '0.01'
            return (
              <>
          <div className="flex items-center gap-1.5">
            <Label htmlFor={`nc-${codigo.toLowerCase()}`}>{campo.label}</Label>
            {campo.obligatorio && <span className="text-[11px] text-ink-500">(obligatorio)</span>}
            {campo.unidad && <span className="text-[11px] text-ink-500">· {campo.unidad}</span>}
            {AYUDA_CAMPO[campo.key as CampoFinancieroKey] && <AyudaInfo tema={campo.label} texto={AYUDA_CAMPO[campo.key as CampoFinancieroKey]!} />}
          </div>
          <Input
            id={`nc-${codigo.toLowerCase()}`}
            type={esTexto ? 'text' : 'number'}
            step={esTexto ? undefined : step}
            min={esTexto ? undefined : campo.min}
            max={esTexto ? undefined : campo.max}
            maxLength={esTexto ? campo.maxLength : undefined}
            required={campo.obligatorio}
            value={valor}
            onChange={(e) => onChange(campo, e.target.value)}
            className="mt-1.5"
          />
          {campo.hint && <p className="mt-1.5 text-[11.5px] text-ink-500">{campo.hint}</p>}
          {errores[codigo] && (
            <p role="alert" className="mt-1.5 text-xs font-semibold text-destructive">
              {errores[codigo]}
            </p>
          )}
              </>
            )
          })()}
        </div>
      ))}
    </div>
  )
}

export function NuevaCargaScreen() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const {
    empresaActiva,
    registrosFinancieros,
    addRegistroFinanciero,
    updateRegistroFinanciero,
    companyContextLoading,
    companyContextUnavailable,
  } = usePortalData()
  const [financialSchema, setFinancialSchema] = useState<FinancialInputSchema | null>(null)
  const [schemaCompanyId, setSchemaCompanyId] = useState<string | null>(null)
  const [schemaErrorCompanyId, setSchemaErrorCompanyId] = useState<string | null>(null)
  const [schemaRetry, setSchemaRetry] = useState(0)
  const activeSchemaRequestKey = useRef<string | null>(null)
  const activeDraftRequestKey = useRef<string | null>(null)
  const [registroRemoto, setRegistroRemoto] = useState<{
    empresaId: string
    registro: RegistroFinanciero
  } | null>(null)
  const [draftLoadError, setDraftLoadError] = useState(false)
  const [draftRetry, setDraftRetry] = useState(0)
  const [draftSaveError, setDraftSaveError] = useState('')
  const [savingDraft, setSavingDraft] = useState(false)
  const [confirmationError, setConfirmationError] = useState('')
  const [confirmingDraft, setConfirmingDraft] = useState(false)
  const [pendingConfirmationId, setPendingConfirmationId] = useState<string | null>(null)
  const [periodosGuardados, setPeriodosGuardados] = useState<string[] | null>(null)
  const [borradorPendiente, setBorradorPendiente] = useState<RegistroFinanciero | null>(null)

  const registroLocal = id
    ? (registrosFinancieros[empresaActiva.id] ?? []).find((r) => r.id === id)
    : undefined
  const registroRemotoVigente = registroRemoto?.empresaId === empresaActiva.id && registroRemoto.registro.id === id
    ? registroRemoto.registro : undefined
  const registroExistente = registroLocal ?? registroRemotoVigente

  const [draft, setDraft] = useState<RegistroFinanciero>(() => registroExistente ?? crearRegistroVacio())
  const [step, setStep] = useState<WizardStep>(1)
  const [maxStepReached, setMaxStepReached] = useState<WizardStep>(1)
  const [errores, setErrores] = useState<Record<string, string>>({})
  // Selección a medias (mes sin año o al revés) mientras el periodo aún no está completo.
  const [periodoParcial, setPeriodoParcial] = useState(() => ({ mes: '', anio: ultimoMesCerrado().slice(0, 4) }))
  const [conceptosEliminados, setConceptosEliminados] = useState<string[]>([])
  const camposPorPaso = useMemo(
    () => camposPorEsquema(financialSchema?.conceptos ?? []),
    [financialSchema],
  )

  useEffect(() => {
    if (companyContextLoading || companyContextUnavailable) return
    const requestKey = `${empresaActiva.id}:${schemaRetry}`
    if (activeSchemaRequestKey.current === requestKey) return
    activeSchemaRequestKey.current = requestKey
    getMyFinancialInputSchema()
      .then((schema) => {
        if (activeSchemaRequestKey.current === requestKey) {
          setFinancialSchema(schema)
          setSchemaCompanyId(schema.empresa_id)
          setSchemaErrorCompanyId(null)
        }
      })
      .catch(() => {
        if (activeSchemaRequestKey.current === requestKey) {
          setSchemaErrorCompanyId(empresaActiva.id)
        }
      })
  }, [empresaActiva.id, schemaRetry, companyContextLoading, companyContextUnavailable])

  // Periodos ya guardados en el servidor: solo para sugerir el siguiente mes en una carga nueva.
  useEffect(() => {
    if (id || companyContextLoading || companyContextUnavailable) return
    let vigente = true
    getMyFinancialRecords()
      .then((rows) => {
        if (!vigente) return
        const registros = rows.map(registroDesdeBorrador)
        setPeriodosGuardados(
          registros
            .filter((r) => r.estado === 'VIGENTE' && r.cierreCompleto !== false && periodoEsElegible(r.periodo, r.periodoCerrado))
            .map((r) => r.periodo)
            .sort(),
        )
        setBorradorPendiente(
          [...registros].filter((r) => r.estado === 'BORRADOR').sort((a, b) => b.periodo.localeCompare(a.periodo))[0] ?? null,
        )
      })
      .catch(() => { /* sin sugerencia: el campo sigue disponible */ })
    return () => { vigente = false }
  }, [id, empresaActiva.id, companyContextLoading, companyContextUnavailable])

  useEffect(() => {
    if (!id || registroLocal || companyContextLoading || companyContextUnavailable) return
    const requestKey = `${empresaActiva.id}:${id}`
    if (activeDraftRequestKey.current === requestKey) return
    activeDraftRequestKey.current = requestKey
    setDraftLoadError(false)
    getCompanyFinancialDraft(empresaActiva.id, id)
      .then((remote) => {
        if (activeDraftRequestKey.current === requestKey) {
          setRegistroRemoto({ empresaId: empresaActiva.id, registro: registroDesdeBorrador(remote) })
        }
      })
      .catch(() => {
        if (activeDraftRequestKey.current === requestKey) setDraftLoadError(true)
      })
  }, [id, empresaActiva.id, registroLocal, companyContextLoading, companyContextUnavailable, draftRetry])

  const [origenDraft, setOrigenDraft] = useState({ empresaId: empresaActiva.id, id, remoto: registroRemotoVigente })
  if (origenDraft.empresaId !== empresaActiva.id || origenDraft.id !== id || origenDraft.remoto !== registroRemotoVigente) {
    setOrigenDraft({ empresaId: empresaActiva.id, id, remoto: registroRemotoVigente })
    setDraft(registroExistente ?? crearRegistroVacio())
    setPendingConfirmationId(null)
    setStep(1)
    setMaxStepReached(1)
    setErrores({})
    setConceptosEliminados([])
  }

  const esEdicion = Boolean(registroExistente)

  const actualizarCampo = (campo: CampoDefinicion, value: string) => {
    const code = campo.codigo ?? campo.key
    setPendingConfirmationId(null)
    setDraft((d) => {
      const values = { ...(d.valores ?? {}) }
      if (value === '') delete values[code]
      else values[code] = value
      const parsed = Number(value)
      return {
        ...d,
        valores: values,
        ...(CODIGOS_MOVIMIENTO_SIN_ACTIVIDAD.has(code) && value !== '' && parsed !== 0 ? { sinActividad: false } : {}),
        ...(campo.tipoDato !== 'TEXTO' && Number.isFinite(parsed)
          ? { [campo.key]: parsed }
          : value === '' && campo.tipoDato !== 'TEXTO'
            ? { [campo.key]: 0 }
            : {}),
      }
    })
    setConceptosEliminados((current) => value === ''
      ? current.includes(code) ? current : [...current, code]
      : current.filter((item) => item !== code))
  }

  const handleContinuar = () => {
    const erroresPaso = validarPaso(step, draft, camposPorPaso)
    setErrores(erroresPaso)
    if (Object.keys(erroresPaso).length > 0) return
    const siguiente = Math.min(step + 1, 10) as WizardStep
    setStep(siguiente)
    setMaxStepReached((m) => (siguiente > m ? siguiente : m))
  }

  const handleAtras = () => {
    if (step === 1) {
      navigate('/app/financiero')
      return
    }
    setErrores({})
    setStep((s) => (s - 1) as WizardStep)
  }

  const irAPaso = (n: WizardStep) => {
    if (n > maxStepReached) return
    setErrores({})
    setStep(n)
  }

  const handleGuardarBorrador = async () => {
    const schema = financialSchema
    if (!schema) return
    if (!draft.periodo) {
      setErrores({ periodo: 'Selecciona el periodo.' })
      setStep(1)
      return
    }
    setSavingDraft(true)
    setDraftSaveError('')
    try {
      const remote = await saveCompanyFinancialDraft(empresaActiva.id, {
        periodo: draft.periodo,
        valores: valoresDesdeRegistro(draft, schema.conceptos),
        eliminar: conceptosEliminados,
        sin_actividad: draft.sinActividad ?? false,
        ...(esEdicion && draft.revisionBorrador
          ? { revision_borrador: draft.revisionBorrador }
          : {}),
        observaciones: draft.observaciones || null,
      })
      const saved = registroDesdeBorrador(remote)
      if (esEdicion) updateRegistroFinanciero(empresaActiva.id, draft.id, saved)
      else addRegistroFinanciero(empresaActiva.id, saved)
      navigate('/app/financiero')
    } catch (error) {
      setDraftSaveError(error instanceof Error ? error.message : 'No pudimos guardar el borrador. Inténtalo de nuevo.')
    } finally {
      setSavingDraft(false)
    }
  }

  // Periodo sugerido: el siguiente al último cierre, solo si ese mes ya terminó en Ecuador.
  // Si ya hay un borrador pendiente, se ofrece retomarlo en lugar de duplicar la carga.
  const periodoSugerido = (() => {
    if (!periodosGuardados || borradorPendiente) return null
    const base = periodosGuardados[periodosGuardados.length - 1]
    const referencia = base ?? ultimoMesCerrado()
    const [anio, mes] = referencia.slice(0, 7).split('-').map(Number)
    const siguiente = new Date(Date.UTC(anio!, mes! - 1 + (base ? 1 : 0), 1))
    const candidato = `${siguiente.getUTCFullYear()}-${String(siguiente.getUTCMonth() + 1).padStart(2, '0')}-01`
    return periodoEstaCerrado(candidato) ? candidato : null
  })()

  const periodoCerrado = draft.periodo ? periodoEsElegible(draft.periodo, undefined) : false
  const mesActual = mesActualEcuador().slice(0, 7)
  const mesSeleccionado = draft.periodo ? draft.periodo.slice(5, 7) : periodoParcial.mes
  const anioSeleccionado = draft.periodo ? draft.periodo.slice(0, 4) : periodoParcial.anio
  const aniosDisponibles = (() => {
    const actual = Number(mesActual.slice(0, 4))
    const anios = Array.from({ length: 10 }, (_, i) => String(actual - i))
    if (anioSeleccionado && !anios.includes(anioSeleccionado)) anios.push(anioSeleccionado)
    return anios
  })()
  const elegirPeriodo = (mes: string, anio: string) => {
    setPendingConfirmationId(null)
    // Un mes futuro no es válido: al cambiar de año se descarta en lugar de autocompletarse.
    const mesValido = mes && anio && `${anio}-${mes}` > mesActual ? '' : mes
    if (mesValido && anio) {
      setErrores(({ periodo: _omitido, ...resto }) => resto)
      setDraft((d) => ({ ...d, periodo: `${anio}-${mesValido}-01` }))
    } else {
      setPeriodoParcial({ mes: mesValido, anio })
      setDraft((d) => ({ ...d, periodo: '' }))
    }
  }

  const descuadre = descuadreBalance(draft)
  const cuadrado = balanceCuadrado(draft)

  if (companyContextLoading) {
    return <p role="status" className="py-6 text-sm text-ink-500">Cargando empresa activa…</p>
  }
  if (companyContextUnavailable) {
    return <p role="alert" className="py-6 text-sm text-destructive">No pudimos confirmar la empresa activa. Recarga para intentarlo de nuevo.</p>
  }
  if (draftLoadError) {
    return (
      <section role="alert" className="rounded-xl border border-line bg-card p-6">
        <h1 className="text-xl font-semibold">No pudimos cargar este borrador</h1>
        <p className="mt-2 text-sm text-ink-700">Revisa tu conexión e intenta nuevamente.</p>
        <button
          type="button"
          className="mt-4 min-h-11 rounded-lg bg-navy-600 px-4 text-sm font-semibold text-white"
          onClick={() => {
            activeDraftRequestKey.current = null
            setDraftLoadError(false)
            setDraftRetry((attempt) => attempt + 1)
          }}
        >
          Reintentar
        </button>
      </section>
    )
  }
  if (id && !registroExistente && !draftLoadError) {
    return <p role="status" className="py-6 text-sm text-ink-500">Cargando borrador financiero…</p>
  }
  if (schemaErrorCompanyId === empresaActiva.id) {
    return (
      <section role="alert" className="rounded-xl border border-line bg-card p-6">
        <h1 className="text-xl font-semibold">No pudimos cargar los campos financieros</h1>
        <p className="mt-2 text-sm text-ink-700">Inténtalo de nuevo en unos momentos.</p>
        <button
          type="button"
          className="mt-4 min-h-11 rounded-lg bg-navy-600 px-4 text-sm font-semibold text-white"
          onClick={() => {
            setSchemaErrorCompanyId(null)
            setSchemaRetry((attempt) => attempt + 1)
          }}
        >
          Reintentar
        </button>
      </section>
    )
  }
  if (schemaCompanyId !== empresaActiva.id || !financialSchema) {
    return <p role="status" className="py-6 text-sm text-ink-500">Cargando campos financieros…</p>
  }
  if (financialSchema.conceptos.length === 0) {
    return (
      <section role="status" className="rounded-xl border border-line bg-card p-6">
        <h1 className="text-xl font-semibold">No hay conceptos financieros configurados</h1>
        <p className="mt-2 text-sm text-ink-700">Pídele a un administrador que revise el esquema de tu industria.</p>
      </section>
    )
  }

  const handleFinalizar = async () => {
    const schema = financialSchema
    if (!schema || !cuadrado || !draft.periodo) return
    setConfirmingDraft(true)
    setConfirmationError('')
    try {
      let recordId = pendingConfirmationId
      if (!recordId) {
        const saved = await saveCompanyFinancialDraft(empresaActiva.id, {
          periodo: draft.periodo,
          valores: valoresDesdeRegistro(draft, schema.conceptos),
          eliminar: conceptosEliminados,
          sin_actividad: draft.sinActividad ?? false,
          ...(esEdicion && draft.revisionBorrador
            ? { revision_borrador: draft.revisionBorrador }
            : {}),
          observaciones: draft.observaciones || null,
        })
        recordId = saved.id
        setPendingConfirmationId(saved.id)
      }
      const confirmed = await confirmCompanyFinancialRecord(empresaActiva.id, recordId)
      const confirmedRecord = registroDesdeBorrador(confirmed)
      if (registroLocal) {
        updateRegistroFinanciero(empresaActiva.id, registroLocal.id, confirmedRecord)
      } else {
        addRegistroFinanciero(empresaActiva.id, confirmedRecord)
      }
      setPendingConfirmationId(null)
      navigate(`/app/financiero/${confirmed.id}`)
    } catch (error) {
      setConfirmationError(
        error instanceof Error ? error.message : 'No pudimos confirmar el registro. Inténtalo de nuevo.',
      )
    } finally {
      setConfirmingDraft(false)
    }
  }

  const pasoActual = PASOS[step - 1]

  return (
    <section className="flex flex-col gap-4.5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">Nueva carga financiera</h1>
          <p className="mt-1.5 text-[14.5px] text-ink-700">
            {empresaActiva.nombre} · valores en USD{draft.periodo ? <> · <span className="font-semibold text-ink-900">{formatPeriodo(draft.periodo)}</span></> : null}
          </p>
        </div>
        <span className="rounded-full bg-navy-100 px-3 py-1 text-[12.5px] font-bold text-navy-700">
          Paso {step} de 10 · {PASOS[step - 1].label}
        </span>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-line sm:hidden" aria-hidden="true">
        <div className="h-full rounded-full bg-navy-600 transition-[width] duration-300" style={{ width: `${(step / 10) * 100}%` }} />
      </div>
      <ol className="hidden items-start sm:flex" aria-label="Pasos de la carga">
        {PASOS.map((p, i) => {
          const hecho = p.n !== step && (p.n < step || p.n < maxStepReached)
          return (
            <li key={p.n} className={`relative flex flex-col items-center ${i < PASOS.length - 1 ? 'flex-1' : ''}`}>
              {i < PASOS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`absolute left-1/2 top-[17px] h-0.5 w-full rounded-full ${p.n < step ? 'bg-emerald-brand' : 'bg-line'}`}
                />
              )}
              <button
                type="button"
                onClick={() => irAPaso(p.n)}
                disabled={p.n > maxStepReached}
                aria-current={p.n === step ? 'step' : undefined}
                aria-label={`Paso ${p.n}: ${p.label}`}
                className={`relative grid h-8.5 w-8.5 shrink-0 place-items-center rounded-full border text-[13px] font-bold transition-colors disabled:cursor-not-allowed ${
                  p.n === step
                    ? 'border-navy-600 bg-navy-600 text-white ring-4 ring-navy-100 dark:ring-navy-600/30'
                    : hecho
                      ? 'border-emerald-brand bg-emerald-brand text-white'
                      : 'border-line bg-card text-ink-500'
                }`}
              >
                {hecho ? <Check className="size-4" strokeWidth={3} aria-hidden="true" /> : p.n}
              </button>
              <span
                aria-hidden="true"
                className={`mt-1.5 hidden max-w-[6.5rem] text-center text-[11.5px] leading-tight lg:block ${
                  p.n === step ? 'font-semibold text-ink-900' : 'text-ink-500'
                }`}
              >
                {p.label}
              </span>
            </li>
          )
        })}
      </ol>

      {draftSaveError && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {draftSaveError}
        </p>
      )}
      {confirmationError && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {confirmationError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4.5 lg:grid-cols-[1fr_280px] lg:items-start">
      <Card as="section" className="p-5">
        <h2 className="text-lg font-semibold">
          {pasoActual.label} <span className="font-normal text-ink-500">· {step} / 10</span>
        </h2>

        {step === 1 && (
          <div className="mt-4 grid grid-cols-1 gap-4.5 sm:grid-cols-2">
            <div>
              <div className="flex items-center gap-1.5">
                <Label htmlFor="nc-periodo">Periodo</Label>
                <AyudaInfo tema="Periodo" texto={AYUDA_CAMPO.periodo!} />
              </div>
              <div className="mt-1.5 grid grid-cols-[1fr_7rem] gap-2">
                <select
                  id="nc-periodo"
                  aria-label="Mes del periodo"
                  value={mesSeleccionado}
                  onChange={(e) => elegirPeriodo(e.target.value, anioSeleccionado)}
                  className={SELECT_PERIODO_CLASS}
                >
                  <option value="">Mes</option>
                  {MESES.map((nombre, i) => {
                    const mes = String(i + 1).padStart(2, '0')
                    return (
                      <option key={mes} value={mes} disabled={!!anioSeleccionado && `${anioSeleccionado}-${mes}` > mesActual}>
                        {nombre}
                      </option>
                    )
                  })}
                </select>
                <select
                  id="nc-periodo-anio"
                  aria-label="Año del periodo"
                  value={anioSeleccionado}
                  onChange={(e) => elegirPeriodo(mesSeleccionado, e.target.value)}
                  className={SELECT_PERIODO_CLASS}
                >
                  <option value="">Año</option>
                  {aniosDisponibles.map((anio) => (
                    <option key={anio} value={anio}>
                      {anio}
                    </option>
                  ))}
                </select>
              </div>
              {errores.periodo && (
                <p role="alert" className="mt-1.5 text-xs font-semibold text-destructive">
                  {errores.periodo}
                </p>
              )}
              {draft.periodo && (
                <p role="status" className={`mt-1.5 text-[12px] ${periodoCerrado ? 'text-ink-500' : 'font-medium text-amber-deep dark:text-amber-brand'}`}>
                  {periodoCerrado
                    ? 'Este mes ya terminó en Ecuador y puede confirmarse cuando el balance esté completo.'
                    : 'Este mes sigue abierto en Ecuador. Puedes guardar el borrador y confirmarlo desde el primer día del mes siguiente.'}
                </p>
              )}
              {!draft.periodo && periodoSugerido && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingConfirmationId(null)
                    setErrores({})
                    setDraft((d) => ({ ...d, periodo: periodoSugerido }))
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-navy-500/30 bg-navy-500/10 px-3 py-1 text-[12.5px] font-semibold text-navy-700 transition-colors hover:bg-navy-500/15"
                >
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  Usar {formatPeriodo(periodoSugerido)}
                </button>
              )}
              {!id && borradorPendiente && (
                <p className="mt-2 text-[12.5px] text-ink-700">
                  {formatPeriodo(borradorPendiente.periodo)} ya está en borrador.{' '}
                  <button
                    type="button"
                    onClick={() => navigate(`/app/financiero/${borradorPendiente.id}/editar`)}
                    className="font-semibold text-navy-600 underline-offset-2 hover:underline"
                  >
                    Retomar ese borrador
                  </button>
                </p>
              )}
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <Label htmlFor="nc-moneda">Moneda</Label>
                <AyudaInfo tema="Moneda" texto={AYUDA_CAMPO.moneda!} />
              </div>
              <Input id="nc-moneda" value="USD · dólar estadounidense" readOnly className="mt-1.5 bg-surface text-ink-500" />
              <p className="mt-1.5 text-[11.5px] text-ink-500">Todos los montos se registran en dólares.</p>
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center gap-1.5">
                <Label htmlFor="nc-observaciones">Observaciones</Label>
                <span className="text-[12px] text-ink-500">(opcional)</span>
                <AyudaInfo tema="Observaciones" texto={AYUDA_CAMPO.observaciones!} />
              </div>
              <Textarea
                id="nc-observaciones"
                rows={3}
                placeholder="Ej.: incluye ventas de temporada o un ajuste contable del mes."
                value={draft.observaciones}
                onChange={(e) => {
                  setPendingConfirmationId(null)
                  setDraft((d) => ({ ...d, observaciones: e.target.value }))
                }}
                className="mt-1.5"
              />
            </div>
          </div>
        )}

        {step >= 2 && step <= 9 && (
          <CamposPaso campos={camposPorPaso[step as 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9]} draft={draft} errores={errores} onChange={actualizarCampo} />
        )}

        {step === 7 && (
          <div className="mt-4 rounded-lg border border-line/70 bg-surface p-3.5">
            <p className="text-[12.5px] text-ink-500">Utilidad neta calculada esperada</p>
            <p className="num mt-1.5 font-display text-xl font-bold">{formatUSD(utilidadNeta(draft))}</p>
          </div>
        )}

        {step === 10 && (
          <div className="mt-4 flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-line/70 bg-surface p-3.5">
                <p className="text-[12.5px] text-ink-500">Activo total</p>
                <p className="num mt-1.5 text-[15px] font-semibold">{formatUSD(activoTotal(draft))}</p>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface p-3.5">
                <p className="text-[12.5px] text-ink-500">Pasivo + patrimonio</p>
                <p className="num mt-1.5 text-[15px] font-semibold">
                  {formatUSD(pasivoTotal(draft) + patrimonio(draft))}
                </p>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface p-3.5">
                <p className="text-[12.5px] text-ink-500">Utilidad neta</p>
                <p className="num mt-1.5 text-[15px] font-semibold">{formatUSD(utilidadNeta(draft))}</p>
              </div>
            </div>
            <p
              className={`rounded-lg p-3.5 text-[13px] font-semibold leading-relaxed ${
                cuadrado ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand' : 'bg-destructive/12 text-destructive'
              }`}
            >
              {cuadrado
                ? `El balance está dentro de la tolerancia de USD ${BALANCE_TOLERANCE_USD.toFixed(2)}.`
                : `El balance no cuadra. Diferencia de ${formatUSD(Math.abs(descuadre))} — revisa los pasos anteriores antes de finalizar.`}
            </p>
            <p className="rounded-lg border border-line bg-surface p-3.5 text-[12.5px] leading-relaxed text-ink-700">
              Para confirmar un mes con actividad, completa todos los saldos del balance y los ingresos, costos y gastos. Si un rubro no aplica, registra USD 0.00; los flujos y datos complementarios pueden quedar vacíos si no tienes esa información.
            </p>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface p-3.5 text-[13px] leading-relaxed text-ink-700">
              <input
                type="checkbox"
                checked={draft.sinActividad ?? false}
                onChange={(event) => {
                  const confirmado = event.target.checked
                  setPendingConfirmationId(null)
                  setDraft((actual) => {
                    const values = { ...(actual.valores ?? {}) }
                    if (confirmado) {
                      for (const concept of financialSchema.conceptos) {
                        if (CODIGOS_MOVIMIENTO_SIN_ACTIVIDAD.has(concept.codigo) && values[concept.codigo] === undefined) {
                          values[concept.codigo] = '0'
                        }
                      }
                    }
                    return { ...actual, sinActividad: confirmado, valores: values }
                  })
                  if (confirmado) {
                    const codigosMovimiento = financialSchema.conceptos
                      .filter((concept) => CODIGOS_MOVIMIENTO_SIN_ACTIVIDAD.has(concept.codigo))
                      .map((concept) => concept.codigo)
                    setConceptosEliminados((current) => current.filter((codigo) => !codigosMovimiento.includes(codigo)))
                  }
                }}
                className="mt-0.5 size-4 shrink-0 accent-navy-600"
              />
              <span>
                <span className="block font-semibold text-ink-900">Confirmo que este mes no hubo actividad</span>
                Si marcas esta opción, los ingresos, costos, gastos, compras, inversiones, ventas y flujos se registran en 0. Completa también todos los saldos del balance, aunque alguno sea cero.
              </span>
            </label>
            {!periodoCerrado && (
              <p role="status" className="rounded-lg border border-amber-brand/40 bg-amber-soft p-3.5 text-[13px] font-medium text-amber-deep dark:text-amber-brand">
                El mes todavía no está cerrado en Ecuador. Puedes guardar este borrador, pero estará disponible para confirmar desde el primer día del siguiente mes.
              </p>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2.5 border-t border-line/70 pt-4 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={handleAtras}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-ink-700 transition-colors hover:bg-surface"
          >
            {step === 1 ? 'Cancelar' : <><ArrowLeft className="size-4" aria-hidden="true" />Atrás</>}
          </button>
          <button
            type="button"
            onClick={handleGuardarBorrador}
            disabled={savingDraft}
            className="min-h-11 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-navy-700 transition-colors hover:bg-surface sm:ml-auto dark:text-white"
          >
            {savingDraft ? 'Guardando…' : 'Guardar borrador'}
          </button>
          {step < 10 ? (
            <button
              type="button"
              onClick={handleContinuar}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white transition-colors hover:bg-navy-700"
            >
              Continuar
              <span className="hidden font-normal text-white/80 sm:inline" aria-hidden="true">· {PASOS[step].label}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinalizar}
              disabled={!cuadrado || !periodoCerrado || confirmingDraft}
              className="min-h-11 rounded-lg bg-emerald-brand px-4.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-deep disabled:opacity-50"
            >
              {confirmingDraft ? 'Confirmando…' : 'Finalizar carga'}
            </button>
          )}
        </div>
      </Card>

      <aside className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4.5 lg:sticky lg:top-4.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold text-ink-700">Resumen en vivo</h3>
          <span className="text-[12px] text-ink-500">{Math.round(((step - 1) / 9) * 100)}% completado</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <div className="h-full rounded-full bg-navy-600 transition-[width] duration-300" style={{ width: `${((step - 1) / 9) * 100}%` }} />
        </div>
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-card p-3">
            <span className="text-[12px] text-ink-500">Activo total</span>
            <span className="num text-[13.5px] font-semibold">{formatUSD(activoTotal(draft))}</span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg bg-card p-3">
            <span className="text-[12px] text-ink-500">Pasivo + patrimonio</span>
            <span className="num text-[13.5px] font-semibold">{formatUSD(pasivoTotal(draft) + patrimonio(draft))}</span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg bg-card p-3">
            <span className="text-[12px] text-ink-500">Utilidad neta</span>
            <span className="num text-[13.5px] font-semibold">{formatUSD(utilidadNeta(draft))}</span>
          </div>
        </div>
        <p
          className={`flex items-start gap-2 rounded-lg p-3 text-[12.5px] font-semibold leading-relaxed ${
            cuadrado ? 'bg-emerald-brand/15 text-emerald-deep dark:text-emerald-brand' : 'bg-destructive/12 text-destructive'
          }`}
        >
          {cuadrado
            ? <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            : <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
          {cuadrado ? 'El balance cuadra hasta este punto.' : `Diferencia actual: ${formatUSD(Math.abs(descuadre))}`}
        </p>
        <p className="text-[12px] leading-relaxed text-ink-500">
          Puedes guardar el borrador en cualquier paso y retomarlo después desde Estados financieros.
        </p>
      </aside>
      </div>
    </section>
  )
}
