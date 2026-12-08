import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import {
  activateOwnedCompany,
  completeCompanyObligation,
  getCompanyObligation,
  generateCompanyObligations,
  getCompanyObligations,
  getCompanyDemoMarker,
  getOwnedCompanies,
  updateCompanyObligationReminder,
  type ObligationCompletion,
  type ObligationGeneration,
  type CompanyObligationItem,
  type OwnedCompanyRecord,
} from '@/api/public'
import { setTabCompanyId } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'
import type {
  Empresa,
  ObligacionEmpresa,
  PreferenciaUsuario,
  RegistroFinanciero,
} from './types'
type CompanyTourData = typeof import('./tour/datos')

const EMPRESA_NO_DISPONIBLE: Empresa = {
  id: '',
  nombre: '',
  ruc: '',
  iniciales: '',
  estado: '',
  plan: '',
  general: { razonSocial: '', tipoContribuyente: 'Persona Natural', fechaConstitucion: '', numeroEmpleados: '' },
  fiscal: { regimenTributario: '', actividadEconomica: '', obligadoContabilidad: 'No', agenteRetencion: 'No' },
  contacto: { correo: '', telefono: '', sitioWeb: '' },
  representante: { nombre: '', cedula: '' },
  ubicacion: { provincia: '', ciudad: '', direccion: '' },
  meta: { fechaRegistroSafe: '' },
}

const SIN_INDICADORES: Record<string, string[]> = {}

const PREFERENCIAS_INICIALES: PreferenciaUsuario = {
  notificacionesInternas: false,
  notificacionesCorreo: false,
  recordatoriosTributarios: false,
  notificacionesContacto: false,
  notificacionesSuscripcion: false,
  frecuenciaResumen: 'NINGUNA',
  modoGuiado: true,
}

function toPortalCompany(record: OwnedCompanyRecord): Empresa {
  const regimenes: Record<OwnedCompanyRecord['regimen_tributario'], string> = {
    GENERAL: 'R\u00e9gimen General',
    RIMPE_EMPRENDEDOR: 'RIMPE Emprendedor',
    RIMPE_NEGOCIO_POPULAR: 'RIMPE Negocio Popular',
  }
  const words = record.nombre_comercial.trim().split(/\s+/).filter(Boolean)
  return {
    id: record.id,
    nombre: record.nombre_comercial,
    ruc: record.ruc,
    iniciales: words.slice(0, 2).map((word) => word[0]?.toUpperCase() ?? '').join('') || '??',
    estado: 'Activa',
    estructuraSocietariaId: record.estructura_societaria_id,
    actividadEconomicaId: record.actividad_economica_id,
    regimenTributarioCodigo: record.regimen_tributario,
    plan: 'Plan Esencial',
    general: {
      razonSocial: record.razon_social,
      tipoContribuyente: record.tipo_persona === 'NATURAL' ? 'Persona Natural' : 'Persona Jur\u00eddica',
      fechaConstitucion: record.fecha_constitucion ?? '',
      numeroEmpleados: String(record.numero_empleados ?? 0),
      ventasAnuales: record.ventas_anuales == null ? '' : String(record.ventas_anuales),
      periodoVentasAnuales: record.periodo_ventas_anuales == null ? '' : String(record.periodo_ventas_anuales),
    },
    clasificacionTamano: {
      tamano: record.tamano_empresa,
      fuente: record.fuente_clasificacion_tamano,
      periodoVentasAnuales: record.periodo_ventas_anuales,
      ventasAnuales: record.ventas_anuales == null ? null : String(record.ventas_anuales),
    },
    fiscal: {
      regimenTributario: regimenes[record.regimen_tributario],
      actividadEconomica: `${record.actividad_economica_codigo} - ${record.actividad_economica_nombre}`,
      obligadoContabilidad: record.lleva_contabilidad ? 'S\u00ed' : 'No',
      agenteRetencion: record.agente_retencion ? 'S\u00ed' : 'No',
    },
    contacto: {
      correo: record.correo_empresarial ?? '',
      telefono: record.telefono_empresarial ?? '',
      sitioWeb: record.sitio_web ?? '',
    },
    representante: record.representante,
    ubicacion: {
      provincia: record.provincia ?? '',
      ciudad: record.ciudad ?? '',
      direccion: record.direccion ?? '',
    },
    meta: {
      fechaRegistroSafe: new Date(record.created_at + 'T12:00:00').toLocaleDateString('es-EC', {
        day: 'numeric', month: 'short', year: 'numeric',
      }),
    },
  }
}

type PortalDataContextValue = {
  empresas: Empresa[]
  empresaActivaId: string
  empresaActiva: Empresa
  serverOwnedCompanyIds: Set<string>
  isReadOnlyTour: boolean
  tourData: CompanyTourData | null
  companyContextUnavailable: boolean
  companyContextLoading: boolean
  setEmpresaActiva: (id: string) => Promise<void>
  addEmpresa: (empresa: Empresa) => void
  updateEmpresa: (id: string, patch: Partial<Empresa>) => void
  registrosFinancieros: Record<string, RegistroFinanciero[]>
  addRegistroFinanciero: (empresaId: string, registro: RegistroFinanciero) => void
  updateRegistroFinanciero: (empresaId: string, id: string, patch: Partial<RegistroFinanciero>) => void
  indicadoresPrincipales: Record<string, string[]>
  obligacionesEmpresa: Record<string, ObligacionEmpresa[]>
  obligationsLoading: boolean
  obligationsError: string | null
  refreshCompanyObligations: (empresaId: string, fechaLimiteDesde?: string, fechaLimiteHasta?: string) => Promise<void>
  refreshCompanyObligation: (empresaId: string, obligationId: string) => Promise<void>
  generateCompanyObligations: (empresaId: string) => Promise<ObligationGeneration>
  marcarObligacionCumplida: (empresaId: string, id: string) => Promise<ObligationCompletion | null>
  activarRecordatorioObligacion: (empresaId: string, id: string, diasAnticipacion: number) => Promise<void>
  desactivarRecordatorioObligacion: (empresaId: string, id: string) => Promise<void>
  planActivoCodigo: string
  preferencias: PreferenciaUsuario
  actualizarPreferencia: <K extends keyof PreferenciaUsuario>(clave: K, valor: PreferenciaUsuario[K]) => void
}

const PortalDataContext = createContext<PortalDataContextValue | null>(null)

function fechaLocalISO(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function primerDiaMesDesplazado(fecha: string, offsetMeses: number): string {
  const [year, month] = fecha.slice(0, 7).split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1 + offsetMeses, 1)).toISOString().slice(0, 10)
}

function ultimoDiaMesDesplazado(fecha: string, offsetMeses: number): string {
  const primerDiaMesSiguiente = primerDiaMesDesplazado(fecha, offsetMeses + 1)
  const ultimoDia = new Date(`${primerDiaMesSiguiente}T00:00:00`)
  ultimoDia.setDate(ultimoDia.getDate() - 1)
  return `${ultimoDia.getFullYear()}-${String(ultimoDia.getMonth() + 1).padStart(2, '0')}-${String(ultimoDia.getDate()).padStart(2, '0')}`
}

function mapearObligacion(item: CompanyObligationItem): ObligacionEmpresa {
  return {
    id: item.id,
    obligacionCodigo: item.codigo,
    periodo: item.periodo,
    periodoHasta: item.periodo_hasta,
    periodicidadAplicada: item.periodicidad,
    fechaLimite: item.fecha_limite,
    fechaCalculada: item.fecha_calculada,
    motivoAjuste: item.motivo_ajuste,
    versionFeriados: item.version_feriados,
    estadoCalculo: item.estado_calculo,
    ...(item.estado === 'NO_APLICA' ? { estadoPersistido: 'NO_APLICA' as const } : {}),
    ...(item.base_calculo === null ? {} : { baseCalculo: Number(item.base_calculo) }),
    ...(item.monto_estimado === null ? {} : { montoEstimado: Number(item.monto_estimado) }),
    estadoMonto: item.estado_monto,
    trazaMonto: item.traza_monto,
    ...(item.fecha_cumplimiento === null ? {} : { fechaCumplimiento: item.fecha_cumplimiento.slice(0, 10) }),
    recordatorioActivo: item.recordatorio_activo,
    ...(item.antelacion_dias === null ? {} : { diasAnticipacion: item.antelacion_dias }),
    ...(item.notas === null ? {} : { notas: item.notas }),
    ...(item.retirada_perfil_en === null ? {} : { retiradaPerfilEn: item.retirada_perfil_en }),
    ...(item.motivo_retiro === null ? {} : { motivoRetiro: item.motivo_retiro }),
  }
}

export function PortalDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [empresasPropias, setEmpresas] = useState<Empresa[]>([])
  const [idSeleccionado, setEmpresaActivaId] = useState('')
  const [serverOwnedCompanyIds, setServerOwnedCompanyIds] = useState<Set<string>>(() => new Set())
  const [tourData, setTourData] = useState<CompanyTourData | null>(null)
  const isReadOnlyTour = tourData !== null
  const [companyContextUnavailable, setCompanyContextUnavailable] = useState(false)
  const [companyContextLoading, setCompanyContextLoading] = useState(true)
  const [registrosReales, setRegistrosFinancieros] = useState<Record<string, RegistroFinanciero[]>>({})
  const [obligacionesReales, setObligacionesEmpresa] = useState<Record<string, ObligacionEmpresa[]>>({})
  const [obligationsLoadingCompanyId, setObligationsLoadingCompanyId] = useState<string | null>(null)
  const [obligationsErrorByCompany, setObligationsErrorByCompany] = useState<Record<string, string>>({})
  const [preferencias, setPreferencias] = useState<PreferenciaUsuario>(PREFERENCIAS_INICIALES)

  const empresas = tourData?.empresasDisponibles ?? empresasPropias
  const empresaActivaId = idSeleccionado || tourData?.empresaActiva.id || ''
  const registrosFinancieros = tourData?.registrosFinancierosSemilla ?? registrosReales
  const obligacionesEmpresa = tourData?.obligacionesEmpresaSemilla ?? obligacionesReales

  useEffect(() => {
    if (user?.role !== 'EMPRESA') return
    let active = true
    getOwnedCompanies()
      .then(async (records) => {
        if (!active) return
        if (records.length === 0) {
          const marker = await getCompanyDemoMarker()
          if (!active) return
          if (!marker.is_demo || !marker.read_only) {
            setTourData(null)
            setCompanyContextUnavailable(true)
            setCompanyContextLoading(false)
            return
          }
          const data = await import('./tour/datos')
          if (!active) return
          setTourData(data)
          setPreferencias(data.preferenciaUsuarioSemilla)
          setCompanyContextUnavailable(false)
          setCompanyContextLoading(false)
          return
        }
        const owned = records.map(toPortalCompany)
        setTourData(null)
        setCompanyContextUnavailable(false)
        setCompanyContextLoading(false)
        setEmpresas(owned)
        setServerOwnedCompanyIds(new Set(records.map((record) => record.id)))
        setEmpresaActivaId(records.find((record) => record.is_active)?.id ?? owned[0]!.id)
      })
      .catch(() => {
        if (active) {
          setEmpresas([])
          setTourData(null)
          setCompanyContextUnavailable(true)
          setCompanyContextLoading(false)
        }
      })
    return () => {
      active = false
    }
  }, [user?.role, user?.userId])

  const empresaActiva = useMemo(
    () => empresas.find((e) => e.id === empresaActivaId) ?? empresas[0] ?? EMPRESA_NO_DISPONIBLE,
    [empresas, empresaActivaId],
  )

  const addEmpresa = (empresa: Empresa) => {
    if (isReadOnlyTour) setPreferencias(PREFERENCIAS_INICIALES)
    setTourData(null)
    setEmpresas((current) => [...current, empresa])
    setServerOwnedCompanyIds((current) => new Set(current).add(empresa.id))
  }

  const setEmpresaActiva = async (id: string) => {
    if (!isReadOnlyTour && serverOwnedCompanyIds.has(id)) {
      await activateOwnedCompany(id)
      setTabCompanyId(id)
    }
    setEmpresaActivaId(id)
  }

  const tabCompanyId =
    !isReadOnlyTour && serverOwnedCompanyIds.has(empresaActiva.id) ? empresaActiva.id : null
  useLayoutEffect(() => {
    setTabCompanyId(tabCompanyId)
    return () => setTabCompanyId(null)
  }, [tabCompanyId])

  const refreshCompanyObligations = useCallback(async (
    companyId: string,
    requestedDueStart?: string,
    requestedDueEnd?: string,
  ) => {
    const today = fechaLocalISO()
    const fechaLimiteDesde = requestedDueStart ?? primerDiaMesDesplazado(today, 0)
    const fechaLimiteHasta = requestedDueEnd ?? ultimoDiaMesDesplazado(today, 11)
    setObligationsLoadingCompanyId(companyId)
    setObligationsErrorByCompany((current) => {
      const next = { ...current }
      delete next[companyId]
      return next
    })
    try {
      const response = await getCompanyObligations(companyId, fechaLimiteDesde, fechaLimiteHasta, today)
      setObligacionesEmpresa((current) => ({
        ...current,
        [companyId]: [
          ...(current[companyId] ?? []).filter((item) =>
            item.fechaLimite < fechaLimiteDesde || item.fechaLimite > fechaLimiteHasta,
          ),
          ...response.items.map(mapearObligacion),
        ],
      }))
    } catch (error) {
      setObligationsErrorByCompany((current) => ({
        ...current,
        [companyId]: error instanceof Error ? error.message : 'No pudimos cargar las obligaciones.',
      }))
    } finally {
      setObligationsLoadingCompanyId((current) => current === companyId ? null : current)
    }
  }, [])

  const refreshCompanyObligation = useCallback(async (companyId: string, obligationId: string) => {
    const today = fechaLocalISO()
    setObligationsLoadingCompanyId(companyId)
    setObligationsErrorByCompany((current) => {
      const next = { ...current }
      delete next[companyId]
      return next
    })
    try {
      const item = await getCompanyObligation(companyId, obligationId, today)
      setObligacionesEmpresa((current) => {
        const existing = current[companyId] ?? []
        return {
          ...current,
          [companyId]: [...existing.filter((obligation) => obligation.id !== item.id), mapearObligacion(item)],
        }
      })
    } catch (error) {
      setObligationsErrorByCompany((current) => ({
        ...current,
        [companyId]: error instanceof Error ? error.message : 'No pudimos cargar la obligación.',
      }))
    } finally {
      setObligationsLoadingCompanyId((current) => current === companyId ? null : current)
    }
  }, [])

  const generateCompanyObligationsForCompany = useCallback(async (companyId: string) => {
    const today = fechaLocalISO()
    const response = await generateCompanyObligations(
      companyId,
      primerDiaMesDesplazado(today, 0),
      primerDiaMesDesplazado(today, 11),
    )
    await refreshCompanyObligations(companyId)
    return response
  }, [refreshCompanyObligations])

  const updateEmpresa = (id: string, patch: Partial<Empresa>) => {
    setEmpresas((current) => current.map((e) => (e.id === id ? { ...e, ...patch } : e)))
  }

  const addRegistroFinanciero = (empresaId: string, registro: RegistroFinanciero) => {
    setRegistrosFinancieros((current) => ({
      ...current,
      [empresaId]: [...(current[empresaId] ?? []), registro],
    }))
  }

  const updateRegistroFinanciero = (empresaId: string, id: string, patch: Partial<RegistroFinanciero>) => {
    setRegistrosFinancieros((current) => ({
      ...current,
      [empresaId]: (current[empresaId] ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }))
  }


  const marcarObligacionCumplida = async (
    empresaId: string,
    id: string,
  ): Promise<ObligationCompletion | null> => {
    if (serverOwnedCompanyIds.has(empresaId)) {
      const response = await completeCompanyObligation(empresaId, id)
      setObligacionesEmpresa((current) => ({
        ...current,
        [empresaId]: (current[empresaId] ?? []).map((obligation) =>
          obligation.id === id
            ? {
                ...obligation,
                fechaCumplimiento: response.fecha_cumplimiento.slice(0, 10),
                ...(response.notas === null ? {} : { notas: response.notas }),
              }
            : obligation,
        ),
      }))
      return response
    }
    return null
  }

  const activarRecordatorioObligacion = async (empresaId: string, id: string, diasAnticipacion: number) => {
    if (serverOwnedCompanyIds.has(empresaId)) {
      await updateCompanyObligationReminder(empresaId, id, true, diasAnticipacion)
    }
    setObligacionesEmpresa((current) => ({
      ...current,
      [empresaId]: (current[empresaId] ?? []).map((o) =>
        o.id === id ? { ...o, recordatorioActivo: true, diasAnticipacion } : o,
      ),
    }))
  }

  const desactivarRecordatorioObligacion = async (empresaId: string, id: string) => {
    const obligation = (obligacionesEmpresa[empresaId] ?? []).find((item) => item.id === id)
    if (serverOwnedCompanyIds.has(empresaId)) {
      await updateCompanyObligationReminder(empresaId, id, false, obligation?.diasAnticipacion ?? 7)
    }
    setObligacionesEmpresa((current) => ({
      ...current,
      [empresaId]: (current[empresaId] ?? []).map((o) =>
        o.id === id ? { ...o, recordatorioActivo: false, diasAnticipacion: undefined } : o,
      ),
    }))
  }


  const actualizarPreferencia = <K extends keyof PreferenciaUsuario>(clave: K, valor: PreferenciaUsuario[K]) => {
    setPreferencias((current) => ({ ...current, [clave]: valor }))
  }

  return (
    <PortalDataContext.Provider
      value={{
        empresas,
        empresaActivaId,
        empresaActiva,
        serverOwnedCompanyIds,
        isReadOnlyTour,
        tourData,
        companyContextUnavailable,
        companyContextLoading: user === null || (user.role === 'EMPRESA' && companyContextLoading),
        setEmpresaActiva,
        addEmpresa,
        updateEmpresa,
        registrosFinancieros,
        addRegistroFinanciero,
        updateRegistroFinanciero,
        indicadoresPrincipales: tourData?.indicadoresPrincipalesSemilla ?? SIN_INDICADORES,
        obligacionesEmpresa,
        obligationsLoading: obligationsLoadingCompanyId === empresaActivaId,
        obligationsError: obligationsErrorByCompany[empresaActivaId] ?? null,
        refreshCompanyObligations,
        refreshCompanyObligation,
        generateCompanyObligations: generateCompanyObligationsForCompany,
        marcarObligacionCumplida,
        activarRecordatorioObligacion,
        desactivarRecordatorioObligacion,
        planActivoCodigo: tourData?.planActivoCodigoSemilla ?? user?.onboardingPlanCode ?? '',
        preferencias,
        actualizarPreferencia,
      }}
    >
      {children}
    </PortalDataContext.Provider>
  )
}

export function usePortalData() {
  const ctx = useContext(PortalDataContext)
  if (!ctx) throw new Error('usePortalData debe usarse dentro de <PortalDataProvider>')
  return ctx
}
