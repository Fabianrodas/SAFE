"""Schemas de entrada/salida para identidad."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nombres: str = Field(min_length=1, max_length=100)
    apellidos: str = Field(min_length=1, max_length=100)
    correo: EmailStr
    password: SecretStr
    legal_document_ids: list[UUID]


class RegisterResponse(BaseModel):
    user_id: UUID
    email: EmailStr
    role: str
    email_verified: bool


class VerifyEmailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    token: SecretStr = Field(min_length=32, max_length=128)


class VerifyEmailResponse(BaseModel):
    email_verified: bool


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    correo: EmailStr
    password: SecretStr
    recordarme: bool = False
    mfa_code: str | None = Field(default=None, pattern=r"^\d{6}$")


class SessionUserResponse(BaseModel):
    user_id: UUID
    email: EmailStr
    nombres: str
    apellidos: str
    telefono: str
    pais: str
    ciudad: str
    role: Literal["EMPRESA", "COLABORADOR", "ADMIN"]
    mfa_enabled: bool
    permissions: list[str]
    profile_state: str
    active_company_id: UUID | None
    collaborator_id: UUID | None
    onboarding_state: Literal[
        "PENDIENTE_TOUR", "PENDIENTE_PLAN", "PENDIENTE_EMPRESA", "COMPLETADO"
    ] = "COMPLETADO"
    onboarding_plan_code: Literal["ESENCIAL", "CRECIMIENTO", "CORPORATIVO"] | None = None


class CompanyOnboardingResponse(BaseModel):
    estado: Literal["PENDIENTE_TOUR", "PENDIENTE_PLAN", "PENDIENTE_EMPRESA", "COMPLETADO"]
    plan_codigo: Literal["ESENCIAL", "CRECIMIENTO", "CORPORATIVO"] | None
    pago_simulado: bool
    tour_completado_en: datetime | None
    empresa_id: UUID | None


class CompanyOnboardingCheckoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    plan_code: Literal["ESENCIAL", "CRECIMIENTO", "CORPORATIVO"]


class LoginResponse(BaseModel):
    user: SessionUserResponse


class MeResponse(BaseModel):
    user: SessionUserResponse


class ForgotPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    correo: EmailStr


class ForgotPasswordResponse(BaseModel):
    accepted: Literal[True] = True


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    token: SecretStr = Field(min_length=32, max_length=128)
    password: SecretStr


class ActivateCollaboratorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    token: SecretStr = Field(min_length=32, max_length=128)
    password: SecretStr


class PasswordChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: SecretStr
    new_password: SecretStr


class AccountResponse(BaseModel):
    user_id: UUID
    nombres: str
    apellidos: str
    email: EmailStr
    email_verified: bool
    telefono: str
    pais: str
    ciudad: str
    mfa_enabled: bool


class AccountPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nombres: str | None = Field(default=None, min_length=1, max_length=100)
    apellidos: str | None = Field(default=None, min_length=1, max_length=100)
    correo: EmailStr | None = None
    telefono: str | None = Field(default=None, max_length=30)
    pais: str | None = Field(default=None, max_length=80)
    ciudad: str | None = Field(default=None, max_length=100)
    password: SecretStr | None = None


class PreferencesResponse(BaseModel):
    notificaciones_internas: bool
    notificaciones_correo: bool
    recordatorios_tributarios: bool
    notificaciones_contacto: bool
    notificaciones_suscripcion: bool
    frecuencia_resumen: Literal["NINGUNA", "SEMANAL", "MENSUAL"]
    modo_guiado: bool


class PreferencesPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    notificaciones_internas: bool | None = None
    notificaciones_correo: bool | None = None
    recordatorios_tributarios: bool | None = None
    notificaciones_contacto: bool | None = None
    notificaciones_suscripcion: bool | None = None
    frecuencia_resumen: Literal["NINGUNA", "SEMANAL", "MENSUAL"] | None = None
    modo_guiado: bool | None = None


class MfaSetupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: SecretStr


class MfaCodeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(pattern=r"^\d{6}$")


class MfaDisableRequest(MfaCodeRequest):
    password: SecretStr


class MfaSetupResponse(BaseModel):
    secret: str
    otpauth_uri: str
