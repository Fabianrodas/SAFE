from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

CommunicationType = Literal["AVISO", "CAMBIO_NORMATIVO", "NOTICIA"]
CommunicationAudience = Literal["EMPRESAS", "PROFESIONALES", "TODOS"]
CommunicationState = Literal["BORRADOR", "PUBLICADA", "ARCHIVADA"]


class AdminCommunicationWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    titulo: str = Field(min_length=1, max_length=180)
    mensaje: str = Field(min_length=1, max_length=2000)
    tipo: CommunicationType
    audiencia: CommunicationAudience

    @field_validator("titulo", "mensaje")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("No puede estar vacío.")
        return value


class AdminCommunicationResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    titulo: str
    mensaje: str
    tipo: CommunicationType
    audiencia: CommunicationAudience
    estado: CommunicationState
    destinatarios: int | None
    published_at: datetime | None
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime
