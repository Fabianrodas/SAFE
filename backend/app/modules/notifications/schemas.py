"""Stable API schemas for internal notifications and reminder commands."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ReminderPatchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    activo: bool
    dias_anticipacion: int = Field(default=7, ge=1, le=90)


class ReminderResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    activo: bool
    dias_anticipacion: int


class NotificationItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    empresa_id: UUID | None
    tipo: str
    titulo: str
    mensaje: str
    prioridad: str
    leida: bool
    enlace_destino: str | None
    created_at: datetime


class NotificationListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[NotificationItem]
    # Cursor opaco para pedir la página siguiente; None cuando no hay más.
    next_cursor: str | None = None
    # Total sin leer del usuario, independiente de la página cargada.
    unread_count: int = 0


class MarkNotificationReadResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    leida: bool
    read_at: datetime


class ProcessRemindersResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    created_count: int
    email_sent_count: int
    email_failed_count: int
    email_queued_count: int = 0
