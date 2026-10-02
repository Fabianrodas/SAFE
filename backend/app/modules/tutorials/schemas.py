"""Response schemas shared by authenticated tutorial catalogs."""

from uuid import UUID

from pydantic import BaseModel


class TutorialResponse(BaseModel):
    id: UUID
    titulo: str
    descripcion: str
    categoria: str
    url_video: str | None
    url_miniatura: str | None
    duracion_segundos: int | None
    orden_visualizacion: int
    published_at: str | None
    estado: str
    audiencia: str
    recurso_disponible: bool
