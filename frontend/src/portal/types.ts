import type { LucideIcon } from 'lucide-react'

export type Tono = 'positivo' | 'atencion' | 'critico' | 'neutro'

export type Empresa = {
  id: string
  nombre: string
  ruc: string
  iniciales: string
  estado: string
  estructuraSocietariaId?: string
  actividadEconomicaId?: string
  regimenTributarioCodigo?: string
  plan: string
  diagnostico?: string
  diagnosticoFecha?: string
  general: {
    razonSocial: string
    tipoContribuyente: 'Persona Natural' | 'Persona Jurídica'
    fechaConstitucion: string
    numeroEmpleados: string
    ventasAnuales?: string
    periodoVentasAnuales?: string
  }
  clasificacionTamano?: {
    tamano: 'MICRO' | 'PEQUENA' | 'MEDIANA' | 'GRANDE'
    fuente: 'VENTAS_ANUALES_DECLARADAS' | 'PERSONAL_REGISTRADO'
    periodoVentasAnuales: number | null
    ventasAnuales: string | null
  }
  fiscal: {
    regimenTributario: string
    actividadEconomica: string
    obligadoContabilidad: 'Sí' | 'No'
    agenteRetencion: 'Sí' | 'No'
  }
  contacto: {
    correo: string
    telefono: string
    sitioWeb: string
  }
  representante: {
    nombre: string
    cedula: string
  }
  ubicacion: {
    provincia: string
    ciudad: string
    direccion: string
  }
  meta: {
    fechaRegistroSafe: string
  }
}

export type Kpi = {
  id: string
  titulo: string
  valor: string
  sub: string
  icon: LucideIcon
  badge?: { texto: string; tono: Tono }
}

export type Indicador = {
  id: string
  nombre: string
  valor: string
  unidad: string
  tendencia?: 'up' | 'down'
  estado: string
  tono: Tono
}

export type Obligacion = {
  id: string
  nombre: string
  periodo: string
  vence: string
  monto: string
  estado: string
  tono: Tono
}

export type Notificacion = {
  id: string
  titulo: string
  mensaje: string
  fecha: string
  leida: boolean
}

export type NavItem = {
  key: string
  label: string
  path: string
  icon: LucideIcon
}

export type ChartSeriesPoint = {
  label: string
  ingresos: number
  gastos: number
  utilidad: number
}

export type EstadoRegistroFinanciero = 'BORRADOR' | 'VIGENTE' | 'REEMPLAZADO'

export type RegistroFinanciero = {
  id: string
  periodo: string // ISO, primer día del mes: '2026-07-01'
  version: number
  revisionBorrador?: number
  valores?: Record<string, string>
  estado: EstadoRegistroFinanciero
  observaciones: string
  /** Metadata del backend: los datos de un mes abierto no son un cierre utilizable. */
  periodoCerrado?: boolean
  sinActividad?: boolean
  cierreCompleto?: boolean
  calidadDatos?: 'BORRADOR' | 'PERIODO_ABIERTO' | 'CIERRE_INCOMPLETO' | 'SIN_ACTIVIDAD_CONFIRMADA' | 'CIERRE_CONFIRMADO'
  // Activo
  efectivoEquivalentes: number
  cuentasPorCobrar: number
  inventarios: number
  otrosActivosCorrientes: number
  activoFijoNeto: number
  otrosActivosNoCorrientes: number
  // Pasivo
  cuentasPorPagar: number
  deudaCortoPlazo: number
  otrosPasivosCorrientes: number
  deudaLargoPlazo: number
  otrosPasivosNoCorrientes: number
  // Patrimonio
  capitalSocial: number
  resultadosAcumulados: number
  // Ingreso / Costo / Gasto
  ingresosOperacionales: number
  otrosIngresos: number
  costoVentas: number
  gastosAdministracion: number
  gastosVentas: number
  otrosGastosOperacionales: number
  gastosFinancieros: number
  impuestoRenta: number
  // Flujo de efectivo
  flujoOperacion: number
  flujoInversion: number
  flujoFinanciamiento: number
  // Complementario
  comprasPeriodo: number
  capex: number
  depreciacion: number
  numeroEmpleadosPeriodo: number
  costoLaboral: number
  gastoID: number
  unidadesVendidas: number
  createdAt: string
  updatedAt: string
}

export type FactorIndicador = 'LIQUIDEZ' | 'SOLVENCIA' | 'GESTION' | 'RENTABILIDAD'
export type SemaforoIndicador = 'VERDE' | 'AMARILLO' | 'ROJO' | 'NO_DISPONIBLE' | 'NO_INTERPRETABLE'

export type IndicadorCalculado = {
  codigo: string
  factor: FactorIndicador
  nombre: string
  unidad: 'RATIO' | 'PORCENTAJE' | 'VECES' | 'DIAS' | null
  valor: number | null
  valorFormateado: string
  semaforo: SemaforoIndicador
  mejorSiMayor: boolean
}

export type SaludFinanciera = {
  puntaje: number // 0-100
  etiqueta: 'Saludable' | 'Estable' | 'En riesgo' | 'Crítico'
  factores: { factor: FactorIndicador; puntaje: number; peso: number }[] // 4 entradas
}

export type CategoriaObligacion = 'TRIBUTARIA' | 'LABORAL' | 'SOCIETARIA' | 'MUNICIPAL'
export type PeriodicidadObligacion = 'MENSUAL' | 'BIMESTRAL' | 'TRIMESTRAL' | 'SEMESTRAL' | 'ANUAL' | 'EVENTUAL'
export type EstadoObligacion = 'PENDIENTE' | 'PROXIMA' | 'VENCIDA' | 'CUMPLIDA' | 'NO_APLICA'

export type ObligacionCatalogo = {
  codigo: string
  nombre: string
  categoria: CategoriaObligacion
  institucion: string
  periodicidad: PeriodicidadObligacion
  formulario: string
  usaNovenoDigito: boolean
  permiteMontoEstimado: boolean
}

export type EstadoMontoObligacion =
  | 'NO_APLICA'
  | 'SIN_DATOS_PARA_ESTIMAR'
  | 'PENDIENTE_REVISION'
  | 'CERO_COMPROBADO'
  | 'ESTIMADO'

export type TrazaMontoObligacion = {
  periodo_desde: string
  periodo_hasta: string
  regla: {
    nombre: string
    revision?: string | null
    vigente_desde: string | null
    vigente_hasta: string | null
  }
  fuente_normativa: { nombre: string; url: string }
  datos_financieros: Array<{
    nombre: string
    valor: string
    unidad: string | null
    periodo_desde: string
    periodo_hasta: string
    versiones: number[]
  }>
  parametros: Array<{
    nombre: string
    valor: string
    unidad: string | null
    fuente: string | null
  }>
  resultado_sin_redondear: string
  redondeo: string
}

export type ObligacionEmpresa = {
  id: string
  obligacionCodigo: string // FK -> ObligacionCatalogo.codigo
  periodo: string // ISO, primer día de mes
  periodoHasta?: string // ISO, último día del ciclo fiscal aplicado
  periodicidadAplicada?: PeriodicidadObligacion
  fechaLimite: string // ISO 'YYYY-MM-DD'
  fechaCalculada?: string | null // Fecha antes del ajuste por día no laborable
  motivoAjuste?: string | null
  versionFeriados?: string | null
  estadoCalculo?: 'CALCULADA' | 'LEGACY_SIN_VERSION'
  estadoPersistido?: 'NO_APLICA'
  retiradaPerfilEn?: string
  motivoRetiro?: 'PROFILE_MISMATCH' | 'PROFILE_PERIODICITY_CHANGED' | 'PROFILE_PERIODICITY_NOT_APPLICABLE'
  baseCalculo?: number
  montoEstimado?: number
  estadoMonto?: EstadoMontoObligacion
  trazaMonto?: TrazaMontoObligacion | null
  fechaCumplimiento?: string // ISO 'YYYY-MM-DD'; presencia = fue marcada cumplida
  recordatorioActivo: boolean
  diasAnticipacion?: number
  notas?: string
}

export type CategoriaEscenario = 'FINANCIERO' | 'TRIBUTARIO' | 'LABORAL' | 'SOCIETARIO'
export type TipoVariableEscenario = 'NUMERO' | 'PORCENTAJE' | 'MONEDA' | 'FECHA' | 'TEXTO' | 'BOOLEANO'
export type NivelRiesgo = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO'

export type EscenarioSimulacion = {
  codigo: string
  nombre: string
  categoria: CategoriaEscenario
  descripcion: string
  implementado: boolean
}

export type VariableEscenario = {
  codigo: string
  label: string
  tipoDato: TipoVariableEscenario
  unidad?: string
  valorMinimo?: number
  valorMaximo?: number
  hint?: string
  default: number | boolean
}

export type SerieMensualSimulacion = {
  mes: string
  costoAcumulado: number
  ingresoAcumulado: number
  utilidadActual: number
  utilidadProyectada: number
}

export type CardResultadoSimulacion = {
  titulo: string
  valor: number
  formato: 'USD' | 'PORCENTAJE'
  sub: string
}

export type ResultadoSimulacion = {
  cards: CardResultadoSimulacion[]
  serie: SerieMensualSimulacion[]
  nivelRiesgo: NivelRiesgo
  riesgoTexto: string
  recomendaciones: string[]
  supuestos: string[]
  limitaciones: string[]
}

export type Simulacion = {
  id: string
  escenarioCodigo: string
  fecha: string // ISO 'YYYY-MM-DD'
  entradas: Record<string, number | boolean>
  resultado: ResultadoSimulacion
}

export type ModalidadAtencion = 'VIRTUAL' | 'PRESENCIAL' | 'AMBAS'

export type EspecialidadProfesional = {
  id: string
  codigo: string
  nombre: string
  categoria: string
}

export type EspecialidadColaboradorRelacion = {
  especialidadId: string
  nombre?: string
  catalogoActivo?: boolean
  esPrincipal: boolean
  aniosExperiencia: number | null
  activo: boolean
}

export type ColaboradorMarketplace = {
  id: string
  nombres: string
  apellidos: string
  areaEspecializacion: string
  profesion: string
  trabajoActual?: string
  numeroLicencia?: string
  entidadEmisora?: string
  descripcionProfesional: string
  modalidadAtencion: ModalidadAtencion
  paisAtencion: string
  ciudadAtencion: string
  zonaHoraria: string
  tarifaReferencial: number
  aniosExperiencia: number | null
  cvVisible: boolean
  cvPresente?: boolean
  credencialPresente?: boolean
  estadoDisponibilidad: 'DISPONIBLE' | 'NO_DISPONIBLE'
  visibleMarketplace: boolean
  estado: 'ACTIVO' | 'SUSPENDIDO' | 'INACTIVO'
  especialidadIds: string[]
  especialidadPrincipalId: string
  calificacionPromedio: number
  cantidadResenas: number
  fotoPerfilUrl?: string
  cvUrl?: string
  archivoCredencialUrl?: string
  especialidades: EspecialidadColaboradorRelacion[]
}

export type ServicioProfesional = {
  id: string
  colaboradorId: string
  nombre: string
  descripcion: string
  duracionEstimadaMinutos: number
  tarifaReferencial: number
  modalidad: Exclude<ModalidadAtencion, 'AMBAS'>
  activo: boolean
}

export type HorarioDisponibilidad = {
  id: string
  colaboradorId: string
  diaSemana: 1 | 2 | 3 | 4 | 5 | 6 | 7
  horaInicio: string
  horaFin: string
  modalidad: ModalidadAtencion | null
  activo: boolean
}

export type ResenaColaborador = {
  id: string
  colaboradorId: string
  autorEmpresa: string
  calificacion: 1 | 2 | 3 | 4 | 5
  comentario: string
  fecha: string
  estado: 'PUBLICADA' | 'OCULTA'
}

export type EstadoSolicitudContacto =
  | 'PENDIENTE_PAGO'
  | 'PAGADA'
  | 'ENVIADA'
  | 'ACEPTADA'
  | 'RECHAZADA'
  | 'CONTACTO_LIBERADO'
  | 'FINALIZADA'
  | 'CANCELADA'
  | 'CADUCADA'

export type SolicitudContacto = {
  id: string
  empresaId: string
  colaboradorId: string
  servicioId: string
  fechaPreferida: string
  horaPreferida: string
  descripcion: string
  estado: EstadoSolicitudContacto
  fechaRespuesta?: string
  motivoRechazo?: string
  contactoLiberadoAt?: string
  createdAt: string
}

export type NuevaSolicitudContacto = Omit<SolicitudContacto, 'id' | 'estado' | 'createdAt' | 'empresaId'>

export type EstadoCita = 'PROGRAMADA' | 'CONFIRMADA' | 'COMPLETADA' | 'CANCELADA'

export type Cita = {
  id: string
  solicitudContactoId: string
  colaboradorId: string
  fechaInicio: string
  fechaFin: string
  modalidad: Exclude<ModalidadAtencion, 'AMBAS'>
  estado: EstadoCita
  enlaceReunion?: string
  ubicacion?: string
  motivoCancelacion?: string
  createdAt: string
}

export type PlanCodigo = string

export type MarcaTarjeta = 'Visa' | 'Mastercard' | 'Tarjeta'
export type TipoMetodoPago = 'Tarjeta de crédito' | 'Tarjeta de débito'

export type MetodoPago = {
  id: string
  marca: MarcaTarjeta
  tipo: TipoMetodoPago
  ultimosCuatro: string
  mesExpiracion: number // 1-12
  anioExpiracion: number
  predeterminado: boolean
  estado: 'ACTIVO'
}

export type NuevoMetodoPago = {
  numeroTarjeta: string // solo se usa para derivar marca/ultimosCuatro, nunca se persiste completo
  mesExpiracion: number
  anioExpiracion: number
}

export type EstadoPagoSuscripcion = 'PAGADO' | 'PENDIENTE' | 'RECHAZADO' | 'REEMBOLSADO'

export type PagoSuscripcion = {
  id: string
  fecha: string // YYYY-MM-DD
  monto: number
  estado: EstadoPagoSuscripcion
  proveedor: string
  referencia: string
  factura: string | null
  mensaje: string | null
  planNombre: string
  createdAt: string // ISO datetime fijo del prototipo
}

export type FrecuenciaResumen = 'NINGUNA' | 'SEMANAL' | 'MENSUAL'

export type PreferenciaUsuario = {
  notificacionesInternas: boolean
  notificacionesCorreo: boolean
  recordatoriosTributarios: boolean
  notificacionesContacto: boolean
  notificacionesSuscripcion: boolean
  frecuenciaResumen: FrecuenciaResumen
  modoGuiado: boolean
}

export type DocumentoLegal = {
  id: string
  titulo: string
  descripcion: string
  href?: string
}

export type AudienciaTutorial = 'EMPRESA' | 'COLABORADOR' | 'TODOS'

export type VideoTutorial = {
  id: string
  titulo: string
  categoria: string
  duracion: string
  descripcion: string
  audiencia: AudienciaTutorial
  url_video?: string | null
  url_miniatura?: string | null
  recurso_disponible?: boolean
}

export type PrioridadNotificacionColaborador = 'BAJA' | 'NORMAL' | 'ALTA' | 'URGENTE'

export type NotificacionColaborador = {
  id: string
  tipo: string
  titulo: string
  mensaje: string
  prioridad: PrioridadNotificacionColaborador
  leida: boolean
  enlaceDestino?: string
  createdAt: string
}

export type CategoriaNotificacionColaborador =
  | 'NEW_REQUEST'
  | 'APPOINTMENT_REMINDER'
  | 'CANCELLATION_RESCHEDULE'
  | 'NEW_REVIEW'
  | 'PRODUCT_UPDATES'

export type FrecuenciaNotificacionColaborador = 'INMEDIATA' | 'DIARIA' | 'SEMANAL' | 'MENSUAL' | 'NINGUNA'

export type PreferenciaNotificacionColaborador = {
  categoria: CategoriaNotificacionColaborador
  correoActivo: boolean
  frecuencia: FrecuenciaNotificacionColaborador
}
