"""Closed response contracts for personal and company JSON exports."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, RootModel

from app.modules.finance.schemas import CompanyDiagnosticResponse
from app.modules.simulations.contratacion_schemas import DetalleContratacion


class _ClosedExport(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CompanyActivationResponse(_ClosedExport):
    active_company_id: str


class CompanyFinancialExportMagnitude(_ClosedExport):
    codigo: str
    version: str
    expresion: str


class CompanyFinancialExportIndicator(_ClosedExport):
    codigo: str
    factor: Literal["LIQUIDEZ", "SOLVENCIA", "GESTION", "RENTABILIDAD"]
    nombre: str
    unidad: Literal["RATIO", "PORCENTAJE", "VECES", "DIAS"] | None
    descripcion: str | None
    valor: str | None
    semaforo: Literal["VERDE", "AMARILLO", "ROJO", "NO_DISPONIBLE"] | None
    estado_calculo: Literal["CALCULADO", "SIN_DATO", "NO_INTERPRETABLE"]
    version_formula: str
    formula: str
    magnitudes: list[CompanyFinancialExportMagnitude]
    metadata_snapshot_completa: bool
    fecha_corte: date
    umbral_bueno: str | None
    umbral_regular: str | None
    mejor_si_mayor: bool | None


class CompanyFinancialExportRecord(_ClosedExport):
    id: str
    empresa_id: str
    periodo: date
    periodo_cerrado: bool
    sin_actividad: bool
    cierre_completo: bool
    calidad_datos: Literal[
        "BORRADOR",
        "PERIODO_ABIERTO",
        "CIERRE_INCOMPLETO",
        "SIN_ACTIVIDAD_CONFIRMADA",
        "CIERRE_CONFIRMADO",
    ]
    version: int
    revision_borrador: int | None
    estado: Literal["BORRADOR", "VIGENTE", "REEMPLAZADO"]
    cluster: str
    utilidad_neta: str
    descuadre_balance: str
    balance_cuadrado: bool
    observaciones: str | None
    valores: dict[str, str]
    indicadores: list[CompanyFinancialExportIndicator]


class CompanySimulationInputExport(_ClosedExport):
    id: str
    codigo: str
    nombre: str
    tipo_dato: Literal["NUMERO", "PORCENTAJE", "MONEDA"]
    unidad: str | None
    value: str
    valor_minimo: str | None
    valor_maximo: str | None
    obligatoria: bool


class CompanySimulationResultExport(_ClosedExport):
    id: str
    codigo: str
    nombre: str
    tipo_resultado: Literal["NUMERO", "PORCENTAJE", "MONEDA"]
    unidad: str | None
    value: str
    formula_sha256: str
    formula_validada: bool
    version_formula: int
    nivel_riesgo: str | None
    explicacion: str | None
    recomendacion: str | None


class CompanySimulationParameterExport(_ClosedExport):
    codigo: str
    nombre: str
    valor: str
    unidad: str | None
    fuente: str
    vigente_desde: date | None
    vigente_hasta: date | None


class CompanySimulationBaseExport(_ClosedExport):
    periodo: date
    version: int


class CompanySimulationExport(_ClosedExport):
    id: str
    empresa_id: str
    escenario_id: str
    codigo_escenario: str
    nombre_escenario: str
    categoria_escenario: Literal["FINANCIERO", "TRIBUTARIO", "LABORAL", "SOCIETARIO"]
    created_at: datetime
    completed_at: datetime
    parametros_sistema: list[CompanySimulationParameterExport]
    detalle_mensual: DetalleContratacion | None
    base_financiera: CompanySimulationBaseExport | None
    inputs: list[CompanySimulationInputExport]
    results: list[CompanySimulationResultExport]
    baseline_comparison_status: Literal["NOT_CONFIGURED"]
    baseline_comparison: None
    disclaimer: str


class _CompanyExportEnvelope(_ClosedExport):
    schema_version: Literal[1]
    generated_at: datetime
    company_id: str


class CompanyFinancialExport(_CompanyExportEnvelope):
    kind: Literal["financial"]
    data: list[CompanyFinancialExportRecord]


class CompanyDiagnosticExport(_CompanyExportEnvelope):
    kind: Literal["diagnostic"]
    data: CompanyDiagnosticResponse


class CompanySimulationHistoryExport(_CompanyExportEnvelope):
    kind: Literal["simulation"]
    data: list[CompanySimulationExport]


class CompanyExportResponse(
    RootModel[
        Annotated[
            CompanyFinancialExport | CompanyDiagnosticExport | CompanySimulationHistoryExport,
            Field(discriminator="kind"),
        ]
    ]
):
    """Company export envelope whose data contract depends on its kind."""


class AccountExportAccount(_ClosedExport):
    id: str
    rol: Literal["EMPRESA", "COLABORADOR"]
    nombres: str
    apellidos: str
    correo: str
    correo_verificado: bool
    telefono: str | None
    pais: str | None
    ciudad: str | None
    mfa_habilitado: bool
    estado: Literal["ACTIVO"]
    ultimo_acceso: datetime | None
    created_at: datetime
    updated_at: datetime


class AccountExportPreferences(_ClosedExport):
    notificaciones_internas: bool
    notificaciones_correo: bool
    recordatorios_tributarios: bool
    notificaciones_contacto: bool
    notificaciones_suscripcion: bool
    frecuencia_resumen: str
    modo_guiado: bool
    updated_at: datetime


class AccountExportLegalAcceptance(_ClosedExport):
    tipo: str
    titulo: str
    version: str
    aceptado_at: datetime
    direccion_ip: str | None
    user_agent: str | None


class AccountExportLegalRepresentative(_ClosedExport):
    nombre: str
    cedula: str | None


class AccountExportCompany(_ClosedExport):
    id: str
    ruc: str
    razon_social: str
    nombre_comercial: str | None
    correo_empresarial: str | None
    telefono_empresarial: str | None
    direccion: str | None
    ciudad: str | None
    provincia: str | None
    sitio_web: str | None
    fecha_constitucion: date | None
    giro_negocio: str | None
    tamano_empresa: str | None
    etapa_negocio: str | None
    numero_empleados: int | None
    lleva_contabilidad: bool
    declara_impuestos: bool
    agente_retencion: bool
    objetivo_principal: str | None
    meta_financiera: Decimal | None
    estado: str
    created_at: datetime
    updated_at: datetime
    representante_legal: AccountExportLegalRepresentative | None


class AccountExportService(_ClosedExport):
    id: str
    nombre: str
    descripcion: str | None
    duracion_estimada_minutos: int | None
    tarifa_referencial: Decimal | None
    moneda: str
    modalidad: str
    activo: bool
    created_at: datetime
    updated_at: datetime


class AccountExportSpecialty(_ClosedExport):
    codigo: str
    nombre: str
    es_principal: bool
    anios_experiencia: int | None
    activo: bool


class AccountExportCollaboratorPreference(_ClosedExport):
    categoria: str
    correo_activo: bool
    frecuencia: str
    updated_at: datetime


class AccountExportCollaborator(_ClosedExport):
    id: str
    area_especializacion: str
    profesion: str
    trabajo_actual: str | None
    numero_licencia: str | None
    entidad_emisora: str | None
    descripcion_profesional: str | None
    modalidad_atencion: str
    pais_atencion: str | None
    ciudad_atencion: str | None
    zona_horaria: str | None
    tarifa_referencial: Decimal | None
    anios_experiencia: int | None
    cv_visible: bool
    estado_disponibilidad: str
    visible_marketplace: bool
    estado: str
    approved_at: datetime | None
    created_at: datetime
    updated_at: datetime
    tiene_cv: bool
    tiene_credencial: bool
    tiene_foto: bool
    servicios: list[AccountExportService]
    especialidades: list[AccountExportSpecialty]
    preferencias_notificacion: list[AccountExportCollaboratorPreference]


class AccountExportDeletionRequest(_ClosedExport):
    id: str
    estado: str
    motivo: str | None
    creado_en: datetime
    resuelto_en: datetime | None
    nota_resolucion: str | None


class AccountExportSession(_ClosedExport):
    fecha_inicio: datetime
    fecha_expiracion: datetime
    fecha_cierre: datetime | None
    revocada: bool
    recordarme: bool
    direccion_ip: str | None
    user_agent: str | None


class AccountExportResponse(_ClosedExport):
    formato: Literal["safe-account-export/v1"]
    generado_en: datetime
    nota: str
    cuenta: AccountExportAccount
    preferencias: AccountExportPreferences | None
    aceptaciones_legales: list[AccountExportLegalAcceptance]
    empresas: list[AccountExportCompany]
    colaborador: AccountExportCollaborator | None
    solicitudes_eliminacion: list[AccountExportDeletionRequest]
    sesiones: list[AccountExportSession]
