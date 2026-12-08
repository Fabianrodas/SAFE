"""Strict API contracts for collaborator notification preferences and inbox items."""

from datetime import datetime
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, model_validator


class CollaboratorNotificationCategory(StrEnum):
    NEW_REQUEST = "NEW_REQUEST"
    APPOINTMENT_REMINDER = "APPOINTMENT_REMINDER"
    CANCELLATION_RESCHEDULE = "CANCELLATION_RESCHEDULE"
    NEW_REVIEW = "NEW_REVIEW"
    PRODUCT_UPDATES = "PRODUCT_UPDATES"


class CollaboratorNotificationFrequency(StrEnum):
    INMEDIATA = "INMEDIATA"
    DIARIA = "DIARIA"
    SEMANAL = "SEMANAL"
    MENSUAL = "MENSUAL"
    NINGUNA = "NINGUNA"


class CollaboratorNotificationPreference(BaseModel):
    model_config = ConfigDict(extra="forbid")

    categoria: CollaboratorNotificationCategory
    correo_activo: bool
    frecuencia: CollaboratorNotificationFrequency


class CollaboratorNotificationPreferencesResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[CollaboratorNotificationPreference]


class CollaboratorNotificationPreferencePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    correo_activo: bool | None = None
    frecuencia: CollaboratorNotificationFrequency | None = None

    @model_validator(mode="after")
    def require_preference_value(self) -> "CollaboratorNotificationPreferencePatch":
        if self.correo_activo is None and self.frecuencia is None:
            raise ValueError("Indica al menos una preferencia para guardar.")
        return self


class CollaboratorNotification(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    tipo: CollaboratorNotificationCategory
    titulo: str
    mensaje: str
    prioridad: str
    leida: bool
    enlace_destino: str | None
    created_at: datetime


class CollaboratorNotificationsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[CollaboratorNotification]
    next_cursor: str | None = None
    unread_count: int = 0


class CollaboratorNotificationReadResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    leida: bool
    read_at: datetime
