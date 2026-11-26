import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePortalData } from '@/portal/PortalDataContext'
import type { Empresa } from '@/portal/types'
import { useAuth } from '@/auth/AuthContext'
import {
  getCompanyOnboardingCatalogs,
  registerCompany,
  validateCompanyRuc,
  type CompanyOnboardingCatalogs,
} from '@/api/public'
import { Card } from '@/portal/components/Card'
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

export function EmpresaRegistrarScreen() {
  const navigate = useNavigate()
  const { updateUser } = useAuth()
  const { empresas, addEmpresa, setEmpresaActiva } = usePortalData()
  const [step, setStep] = useState<WizardStep>(1)
  const [draft, setDraft] = useState<FormDraft>(EMPTY_DRAFT)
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

  function retryCatalogs() {
    setCatalogLoading(true)
    setCatalogError('')
    setCatalogAttempt((attempt) => attempt + 1)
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
      setStep(1)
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
      const id = created.id
      const nuevaEmpresa: Empresa = {
        id,
        nombre: created.nombre_comercial,
        ruc: created.ruc,
        iniciales: buildIniciales(created.nombre_comercial),
        estado: 'Activa',
        plan: 'Plan Esencial',
        general: draft.general,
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
      setSubmitError(error instanceof Error ? error.message : 'No pudimos registrar la empresa. Intenta nuevamente.')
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
              setStructureId('')
            }}
            onStructureChange={setStructureId}
          />
        )}

        {step === 2 && (
          <PasoDatosFiscales fiscal={draft.fiscal} errors={errors} catalogs={catalogs} onFiscalChange={updateFiscal} />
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
        {submitError ? <p role="alert" className="mt-3 text-sm font-semibold text-destructive">{submitError}</p> : null}
      </Card>
    </section>
  )
}
