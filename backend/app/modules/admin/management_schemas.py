"""DTOs acotados para la gestion administrativa de cuentas y perfiles."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

AccountState = Literal["ACTIVO", "BLOQUEADO", "SUSPENDIDO", "INACTIVO"]
CompanyState = Literal["ACTIVA", "INCOMPLETA", "SUSPENDIDA", "INACTIVA"]
CollaboratorState = Literal["ACTIVO", "SUSPENDIDO", "INACTIVO"]


class AdminManagementPage(BaseModel):
    total: int
    page: int
    page_size: int
    total_pages: int


class AdminManagedUser(BaseModel):
    id: UUID
    role: Literal["EMPRESA", "COLABORADOR"]
    nombres: str
    apellidos: str
    correo: str
    telefono: str | None
    pais: str | None
    ciudad: str | None
    correo_verificado: bool
    mfa_habilitado: bool
    estado: AccountState
    ultimo_acceso: datetime | None
    created_at: datetime
    no_company: bool


class AdminManagedUsersPage(AdminManagementPage):
    items: list[AdminManagedUser]


class AdminManagedCompany(BaseModel):
    id: UUID
    usuario_id: UUID
    owner_nombres: str
    owner_apellidos: str
    owner_correo: str
    owner_estado: AccountState
    owner_correo_verificado: bool
    owner_mfa_habilitado: bool
    actividad_economica: str | None
    cluster: str | None
    estructura_societaria: str | None
    tipo_contribuyente: str | None
    ruc: str
    razon_social: str
    nombre_comercial: str
    correo_empresarial: str | None
    telefono_empresarial: str | None
    direccion: str | None
    ciudad: str | None
    provincia: str | None
    sitio_web: str | None
    fecha_constitucion: date | None
    giro_negocio: str | None
    tamano_empresa: str
    etapa_negocio: str
    numero_empleados: int | None
    lleva_contabilidad: bool | None
    declara_impuestos: bool | None
    estado: CompanyState
    plan: str
    next_plan: str | None
    next_plan_effective_at: date | None
    subscription_state: str
    renewal: date | None
    created_at: datetime


class AdminManagedCompaniesPage(AdminManagementPage):
    items: list[AdminManagedCompany]


class AdminManagedCollaborator(BaseModel):
    id: UUID
    usuario_id: UUID
    nombres: str
    apellidos: str
    correo: str
    account_state: AccountState
    account_email_verified: bool
    account_mfa_enabled: bool
    area_especializacion: str
    profesion: str
    trabajo_actual: str | None
    modalidad_atencion: str
    pais_atencion: str | None
    ciudad_atencion: str | None
    anios_experiencia: int | None
    cv_visible: bool
    estado_disponibilidad: str
    visible_marketplace: bool
    estado: str
    approved_at: datetime
    created_at: datetime
    specialties: list[str]
    active_appointments: int = Field(ge=0)


class AdminManagedCollaboratorsPage(AdminManagementPage):
    items: list[AdminManagedCollaborator]


class AdminManagedUserStatePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    estado: Literal["ACTIVO", "SUSPENDIDO"]


class AdminManagedUserStateResponse(BaseModel):
    id: UUID
    estado: Literal["ACTIVO", "SUSPENDIDO"]
