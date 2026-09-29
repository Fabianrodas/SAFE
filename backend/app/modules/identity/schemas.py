"""Schemas de entrada/salida para identidad."""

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


class LoginResponse(BaseModel):
    user: SessionUserResponse


class MeResponse(BaseModel):
    user: SessionUserResponse
