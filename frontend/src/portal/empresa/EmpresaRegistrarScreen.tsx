import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, X } from 'lucide-react'
import { usePortalData } from '@/portal/PortalDataContext'
import type { Empresa } from '@/portal/types'
import { useAuth } from '@/auth/AuthContext'
import {
  ApiRequestError,
  getCompanyOnboardingCatalogs,
  registerCompany,
  validateCompanyRuc,
  type CompanyOnboardingCatalogs,
} from '@/api/public'
import { Card } from '@/portal/components/Card'
import {
  borrarBorradorRegistroEmpresa,
  guardarBorradorRegistroEmpresa,
  leerBorradorRegistroEmpresa,
} from './registrar/borrador'
import {
  EMPTY_DRAFT,
  STEPS,
  buildIniciales,
  validateStep1,
  validateStep2,
  validateStep3,
  type FormDraft,
  type WizardStep,
} from './registrar/wizard'
import { PasosIndicador } from './registrar/PasosIndicador'
import { PasoDatosGenerales } from './registrar/PasoDatosGenerales'
import { PasoDatosFiscales } from './registrar/PasoDatosFiscales'
import { PasoContacto } from './registrar/PasoContacto'
import { PasoRevision } from './registrar/PasoRevision'

const SERVER_FIELD_MAP: Record<string, { key: string; label: string; step: WizardStep }> = {
  ruc: { key: 'ruc', label: 'RUC', step: 1 },
  razon_social: { key: 'razonSocial', label: 'Razón social', step: 1 },
  nombre_comercial: { key: 'nombre', label: 'Nombre comercial', step: 1 },
  tipo_persona: { key: 'tipoContribuyente', label: 'Tipo de contribuyente', step: 1 },
  estructura_societaria_id: { key: 'estructura', label: 'Estructura societaria', step: 1 },
  fecha_constitucion: { key: 'fechaConstitucion', label: 'Fecha de constitución', step: 1 },
  numero_empleados: { key: 'numeroEmpleados', label: 'Número de empleados', step: 1 },
  ventas_anuales: { key: 'ventasAnuales', label: 'Ventas anuales', step: 1 },
  periodo_ventas_anuales: { key: 'periodoVentasAnuales', label: 'Año de las ventas', step: 1 },
  regimen_tributario: { key: 'regimenTributario', label: 'Régimen tributario', step: 2 },
  actividad_economica_id: { key: 'actividadEconomica', label: 'Actividad económica', step: 2 },
  lleva_contabilidad: { key: 'obligadoContabilidad', label: 'Obligado a llevar contabilidad', step: 2 },
  agente_retencion: { key: 'agenteRetencion', label: 'Agente de retención', step: 2 },
  correo_empresarial: { key: 'correo', label: 'Correo', step: 3 },
  telefono_empresarial: { key: 'telefono', label: 'Teléfono', step: 3 },
  sitio_web: { key: 'sitioWeb', label: 'Sitio web', step: 3 },
  'representante.nombre': { key: 'representanteNombre', label: 'Nombre del representante legal', step: 3 },
  'representante.cedula': { key: 'representanteCedula', label: 'La cédula del representante', step: 3 },
  provincia: { key: 'provincia', label: 'Provincia', step: 3 },
  ciudad: { key: 'ciudad', label: 'Ciudad', step: 3 },
  direccion: { key: 'direccion', label: 'Dirección', step: 3 },
}

const CEDULA_HELP = 'Ingresa los 10 dígitos de la cédula, sin espacios ni guiones.'
const FIELD_IDS: Record<string, string> = {
  razonSocial: 'reg-razon-social', nombre: 'reg-nombre-comercial', ruc: 'reg-ruc',
  tipoContribuyente: 'reg-tipo-contribuyente', estructura: 'reg-estructura',
  fechaConstitucion: 'reg-fecha-constitucion', numeroEmpleados: 'reg-num-empleados',
  ventasAnuales: 'reg-ventas-anuales', periodoVentasAnuales: 'reg-periodo-ventas',
  regimenTributario: 'reg-regimen', actividadEconomica: 'reg-actividad', correo: 'reg-correo',
  telefono: 'reg-telefono', representanteNombre: 'reg-rep-nombre',
  representanteCedula: 'reg-rep-cedula', provincia: 'reg-provincia', ciudad: 'reg-ciudad',
  direccion: 'reg-direccion',
}

function pasoDeErrores(errors: Record<string, string>): WizardStep {
  const keys = Object.keys(errors)
  if (keys.some((key) => ['razonSocial', 'nombre', 'ruc', 'fechaConstitucion', 'numeroEmpleados', 'estructura'].includes(key))) return 1
  if (keys.some((key) => ['ventasAnuales', 'periodoVentasAnuales'].includes(key))) return 1
  if (keys.some((key) => ['regimenTributario', 'actividadEconomica'].includes(key))) return 2
  if (keys.length > 0) return 3
  return 4
}

function erroresDeServidor(error: ApiRequestError) {
  const errors: Record<string, string> = {}
  const details: string[] = []
  let firstStep: WizardStep | undefined
  for (const [field, messages] of Object.entries(error.fieldErrors)) {
    const mapped = SERVER_FIELD_MAP[field]
    if (!mapped || !messages.length) continue
    const detail = field === 'representante.cedula'
      ? CEDULA_HELP
      : field === 'correo_empresarial'
        ? 'Ingresa un correo electrónico válido.'
        : field === 'numero_empleados'
          ? 'Ingresa un número entero de empleados igual o mayor a cero.'
          : field === 'fecha_constitucion'
            ? 'La fecha de constitución no puede ser futura en Ecuador.'
      : messages[0] === 'El formato no es válido.'
        ? 'Revisa el formato ingresado.'
        : messages[0]
    errors[mapped.key] = detail
    firstStep ??= mapped.step
    details.push(`${mapped.label}: ${detail}`)
  }
  return { errors, step: firstStep, message: details[0] ?? error.message }
}

export function EmpresaRegistrarScreen() {
  const navigate = useNavigate()
  const { user, updateUser } = useAuth()
  const userId = user?.role === 'EMPRESA' ? user.userId : undefined
  const { empresas, addEmpresa, setEmpresaActiva } = usePortalData()
  const [step, setStep] = useState<WizardStep>(1)
  const [draft, setDraft] = useState<FormDraft>(EMPTY_DRAFT)
  const [draftRestored, setDraftRestored] = useState(false)
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [catalogs, setCatalogs] = useState<CompanyOnboardingCatalogs | null>(null)
  const [catalogError, setCatalogError] = useState('')
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogAttempt, setCatalogAttempt] = useState(0)
  const [rucValidating, setRucValidating] = useState(false)
  const [rucValidationMessage, setRucValidationMessage] = useState('')
  const [structureId, setStructureId] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const formReady = hydratedUserId === (userId ?? null)

  useEffect(() => {
    const firstError = Object.keys(errors).find((key) => FIELD_IDS[key])
    if (!firstError) return
    document.getElementById(FIELD_IDS[firstError]!)?.focus()
  }, [errors, step])

  useEffect(() => {
    let mounted = true
    getCompanyOnboardingCatalogs()
      .then((value) => { if (mounted) setCatalogs(value) })
      .catch((error: unknown) => {
        if (mounted) setCatalogError(error instanceof Error ? error.message : 'No pudimos cargar los catálogos de empresa.')
      })
      .finally(() => { if (mounted) setCatalogLoading(false) })
    return () => { mounted = false }
  }, [catalogAttempt])

  useEffect(() => {
    setHydratedUserId(null)
    setDraftRestored(false)
    setStep(1)
    setDraft(EMPTY_DRAFT)
    setStructureId('')
    if (!userId) return

    const saved = leerBorradorRegistroEmpresa(userId)
    if (saved) {
      setDraft(saved.draft)
      setStep(saved.step)
      setStructureId(saved.structureId)
      setDraftRestored(true)
    }
    setHydratedUserId(userId)
  }, [userId])

  useEffect(() => {
    if (!userId || !formReady) return
    guardarBorradorRegistroEmpresa(userId, draft, step, structureId)
  }, [draft, formReady, step, structureId, userId])

  function retryCatalogs() {
    setCatalogLoading(true)
    setCatalogError('')
    setCatalogAttempt((attempt) => attempt + 1)
  }

  function descartarBorrador() {
    if (userId) borrarBorradorRegistroEmpresa(userId)
    setDraft(EMPTY_DRAFT)
    setStep(1)
    setStructureId('')
    setErrors({})
    setRucValidationMessage('')
    setSubmitError('')
    setDraftRestored(false)
  }

  const updateGeneral = (patch: Partial<FormDraft['general']>) =>
    setDraft((d) => ({ ...d, general: { ...d.general, ...patch } }))
  const updateFiscal = (patch: Partial<FormDraft['fiscal']>) =>
    setDraft((d) => ({ ...d, fiscal: { ...d.fiscal, ...patch } }))
  const updateContacto = (patch: Partial<FormDraft['contacto']>) =>
    setDraft((d) => ({ ...d, contacto: { ...d.contacto, ...patch } }))
  const updateRepresentante = (patch: Partial<FormDraft['representante']>) =>
    setDraft((d) => ({ ...d, representante: { ...d.representante, ...patch } }))
  const updateUbicacion = (patch: Partial<FormDraft['ubicacion']>) =>
    setDraft((d) => ({ ...d, ubicacion: { ...d.ubicacion, ...patch } }))

  const handleNext = async () => {
    setSubmitError('')
    if (!catalogs) {
      setCatalogError('Los catálogos son necesarios para continuar. Vuelve a intentar cargarlos.')
      return
    }
    const stepErrors = step === 1
      ? validateStep1(draft, structureId)
      : step === 2
        ? validateStep2(draft)
        : validateStep3(draft)
    setErrors(stepErrors)
    if (Object.keys(stepErrors).length > 0) return
    if (step === 1) {
      setRucValidationMessage('')
      setRucValidating(true)
      try {
        const validation = await validateCompanyRuc(draft.ruc)
        if (!validation.is_valid) {
          setErrors((current) => ({ ...current, ruc: validation.message }))
          return
        }
        setRucValidationMessage(validation.message)
      } catch (error) {
        setCatalogError(error instanceof Error ? error.message : 'No pudimos validar el formato del RUC.')
        return
      } finally {
        setRucValidating(false)
      }
    }
    setStep((s) => (s < 4 ? ((s + 1) as WizardStep) : s))
  }

  const handleBack = () => {
    setSubmitError('')
    if (step === 1) {
      navigate(empresas.length > 0 ? '/app/empresa' : '/app/dashboard')
      return
    }
    setErrors({})
    setStep((s) => ((s - 1) as WizardStep))
  }

  const handleConfirmar = async () => {
    const allErrors = {
      ...validateStep1(draft, structureId),
      ...validateStep2(draft),
      ...validateStep3(draft),
    }
    if (Object.keys(allErrors).length > 0) {
      setErrors(allErrors)
      setStep(pasoDeErrores(allErrors))
      return
    }
    if (!catalogs || submitting) return
    const activity = catalogs.actividades_economicas.find(
      (option) => option.codigo + ' - ' + option.nombre === draft.fiscal.actividadEconomica,
    )
    const regime = catalogs.regimenes_tributarios.find(
      (option) => option.nombre === draft.fiscal.regimenTributario,
    )
    const personType = catalogs.tipos_persona.find(
      (option) => option.nombre === draft.general.tipoContribuyente,
    )
    if (!activity || !regime || !personType) {
      setSubmitError('Vuelve a seleccionar la actividad, el r?gimen y el tipo de contribuyente.')
      return
    }
    setSubmitting(true)
    setSubmitError('')
    try {
      const created = await registerCompany({
        ruc: draft.ruc.trim(),
        razon_social: draft.general.razonSocial.trim(),
        nombre_comercial: draft.nombre.trim(),
        tipo_persona: personType.codigo as 'NATURAL' | 'JURIDICA',
        estructura_societaria_id: structureId,
        regimen_tributario: regime.codigo,
        actividad_economica_id: activity.id,
        fecha_constitucion: draft.general.fechaConstitucion,
        numero_empleados: Number(draft.general.numeroEmpleados),
        ventas_anuales: draft.general.ventasAnuales.trim()
          ? Number(draft.general.ventasAnuales.replace(',', '.'))
          : null,
        periodo_ventas_anuales: draft.general.periodoVentasAnuales.trim()
          ? Number(draft.general.periodoVentasAnuales)
          : null,
        lleva_contabilidad: draft.fiscal.obligadoContabilidad !== 'No',
        agente_retencion: draft.fiscal.agenteRetencion !== 'No',
        correo_empresarial: draft.contacto.correo.trim(),
        telefono_empresarial: draft.contacto.telefono.trim(),
        sitio_web: draft.contacto.sitioWeb.trim() || null,
        representante: {
          nombre: draft.representante.nombre.trim(),
          cedula: draft.representante.cedula.trim(),
        },
        provincia: draft.ubicacion.provincia,
        ciudad: draft.ubicacion.ciudad.trim(),
        direccion: draft.ubicacion.direccion.trim(),
      })
      if (userId) borrarBorradorRegistroEmpresa(userId)
      setDraftRestored(false)
      const id = created.id
      const nuevaEmpresa: Empresa = {
        id,
        nombre: created.nombre_comercial,
        ruc: created.ruc,
        iniciales: buildIniciales(created.nombre_comercial),
        estado: 'Activa',
        plan: 'Plan Esencial',
        general: draft.general,
        clasificacionTamano: {
          tamano: created.tamano_empresa,
          fuente: created.fuente_clasificacion_tamano,
          periodoVentasAnuales: created.periodo_ventas_anuales,
          ventasAnuales: created.ventas_anuales === null ? null : String(created.ventas_anuales),
        },
        fiscal: draft.fiscal,
        contacto: draft.contacto,
        representante: draft.representante,
        ubicacion: draft.ubicacion,
        meta: {
          fechaRegistroSafe: new Date(created.created_at + 'T12:00:00').toLocaleDateString('es-EC', {
            day: 'numeric', month: 'short', year: 'numeric',
          }),
        },
      }
      addEmpresa(nuevaEmpresa)
      setEmpresaActiva(id)
      updateUser({ onboardingState: 'COMPLETADO', activeCompanyId: id })
      navigate('/app/dashboard')
    } catch (error) {
      if (error instanceof ApiRequestError && Object.keys(error.fieldErrors).length > 0) {
        const result = erroresDeServidor(error)
        setErrors(result.errors)
        if (result.step) setStep(result.step)
        setSubmitError(result.message)
      } else {
        setSubmitError(error instanceof Error ? error.message : 'No pudimos registrar la empresa. Intenta nuevamente.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="flex flex-col gap-4.5">
      <div>
        <h1 className="text-[28px] font-bold leading-tight">Registrar empresa</h1>
        <p className="mt-1.5 text-[14.5px] text-ink-700">
          Cuatro pasos. La empresa se crea solo cuando confirmes en la revisión.
        </p>
      </div>

      {!formReady ? (
        <p role="status" className="rounded-xl border border-line bg-card p-4 text-sm text-ink-700">
          Recuperando tu avance del registro…
        </p>
      ) : (
        <>
          {draftRestored ? (
            <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-navy-200 bg-navy-50 p-4 text-sm text-navy-950 dark:border-navy-700 dark:bg-navy-950/35 dark:text-ink-100">
              <p className="min-w-0 flex-1">
                <strong>Recuperamos tu avance para esta cuenta.</strong>{' '}
                Se guarda solo en esta pestaña hasta 24 horas; por privacidad no incluye el RUC ni la cédula del representante, así que vuelve a ingresarlos.
              </p>
              <button type="button" onClick={descartarBorrador} className="min-h-10 rounded-lg border border-current/25 px-3 font-semibold hover:bg-white/40 dark:hover:bg-white/10">
                Descartar borrador
              </button>
            </div>
          ) : null}

      <PasosIndicador step={step} />

      {catalogLoading ? <p role="status" className="text-sm text-ink-700">Cargando catálogos de empresa…</p> : null}
      {catalogError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <span>{catalogError}</span>
          <button type="button" className="font-semibold underline" onClick={retryCatalogs}>Reintentar</button>
        </div>
      ) : null}

      <Card as="section" className="p-5">
        <h2 className="text-lg font-semibold">{STEPS[step - 1].label}</h2>

        {step === 1 && (
          <PasoDatosGenerales
            draft={draft}
            errors={errors}
            catalogs={catalogs}
            structureId={structureId}
            rucValidationMessage={rucValidationMessage}
            onGeneralChange={updateGeneral}
            onNombreChange={(nombre) => setDraft((d) => ({ ...d, nombre }))}
            onRucChange={(ruc) => setDraft((d) => ({ ...d, ruc }))}
            onTipoContribuyenteChange={(tipoContribuyente) => {
              updateGeneral({ tipoContribuyente })
              if (tipoContribuyente === 'Persona Jurídica') {
                setDraft((current) => ({
                  ...current,
                  fiscal: {
                    ...current.fiscal,
                    regimenTributario: current.fiscal.regimenTributario.includes('Negocio Popular')
                      ? catalogs?.regimenes_tributarios.find((option) => option.codigo === 'GENERAL')?.nombre ?? ''
                      : current.fiscal.regimenTributario,
                    obligadoContabilidad: 'Sí',
                  },
                }))
              }
              setStructureId('')
            }}
            onStructureChange={setStructureId}
          />
        )}

        {step === 2 && (
          <PasoDatosFiscales
            fiscal={draft.fiscal}
            errors={errors}
            catalogs={catalogs}
            esSociedad={draft.general.tipoContribuyente === 'Persona Jurídica'}
            onFiscalChange={updateFiscal}
          />
        )}

        {step === 3 && (
          <PasoContacto
            draft={draft}
            errors={errors}
            catalogs={catalogs}
            onContactoChange={updateContacto}
            onRepresentanteChange={updateRepresentante}
            onUbicacionChange={updateUbicacion}
          />
        )}

        {step === 4 && <PasoRevision draft={draft} />}

        <div className="mt-5 flex flex-wrap justify-end gap-2.5 border-t border-line/70 pt-4">
          <button
            type="button"
            onClick={handleBack}
            className="min-h-11 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink-700"
          >
            Atrás
          </button>
          {step < 4 ? (
            <button
              type="button"
              onClick={() => void handleNext()}
              disabled={catalogLoading || rucValidating || !catalogs}
              className="min-h-11 rounded-lg bg-navy-600 px-4.5 text-sm font-semibold text-white"
            >
              Siguiente
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleConfirmar()}
              disabled={submitting}
              className="min-h-11 rounded-lg bg-emerald-brand px-4.5 text-sm font-semibold text-white"
            >
              {submitting ? 'Registrando…' : 'Registrar empresa'}
            </button>
          )}
        </div>
      </Card>
      {submitError ? (
        <div
          data-testid="registro-empresa-toast"
          role="alert"
          aria-live="assertive"
          className="fixed right-4 top-20 z-[110] flex w-[min(440px,calc(100vw-2rem))] items-start gap-3 rounded-xl border border-red-300 bg-white p-4 text-sm text-red-900 shadow-xl dark:border-red-400/30 dark:bg-card dark:text-ink-900"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
          <p className="min-w-0 flex-1 font-semibold">{submitError}</p>
          <button
            type="button"
            aria-label="Cerrar aviso"
            onClick={() => setSubmitError('')}
            className="rounded p-1 text-ink-600 hover:bg-surface"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
        </>
      )}
    </section>
  )
}
