"""Schemas de entrada/salida para identidad."""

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
