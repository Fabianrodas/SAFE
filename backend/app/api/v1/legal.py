"""Documentos legales publicados disponibles sin autenticación."""

from collections.abc import AsyncIterator
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.errors import ServiceUnavailableError

router = APIRouter(tags=["legal"])


class LegalDocument(BaseModel):
    """Proyección pública de una versión legal vigente."""

    id: UUID
    type: str
    title: str
    version: str
    content: str | None
    url: str | None
    published_on: date | None
    effective_from: date | None
    effective_until: date | None


async def get_read_session(request: Request) -> AsyncIterator[AsyncSession]:
    """Abre una sesión de lectura por request y la cierra al terminar."""
    factory: async_sessionmaker[AsyncSession] | None = getattr(
        request.app.state, "session_factory", None
    )
    if factory is None:
        raise ServiceUnavailableError(
            "DATABASE_NOT_CONFIGURED", "El servicio no tiene base de datos configurada."
        )

    async with factory() as session:
        yield session


@router.get(
    "/legal/documents/current",
    response_model=list[LegalDocument],
    summary="Documentos legales vigentes",
)
async def read_current_legal_documents(
    session: Annotated[AsyncSession, Depends(get_read_session)],
) -> list[LegalDocument]:
    """Devuelve el documento publicado y vigente más reciente de cada tipo."""
    statement = text(
        """
        WITH current_documents AS (
            SELECT
                documento_legal_id,
                tipo,
                titulo,
                version,
                contenido,
                url_documento,
                fecha_publicacion,
                vigente_desde,
                vigente_hasta,
                row_number() OVER (
                    PARTITION BY tipo
                    ORDER BY
                        vigente_desde DESC NULLS LAST,
                        fecha_publicacion DESC NULLS LAST,
                        created_at DESC,
                        documento_legal_id DESC
                ) AS position
            FROM public.documento_legal
            WHERE estado = 'PUBLICADO'
              AND (fecha_publicacion IS NULL OR fecha_publicacion <= CURRENT_DATE)
              AND (vigente_desde IS NULL OR vigente_desde <= CURRENT_DATE)
              AND (vigente_hasta IS NULL OR vigente_hasta >= CURRENT_DATE)
        )
        SELECT
            documento_legal_id AS id,
            tipo AS type,
            titulo AS title,
            version,
            contenido AS content,
            url_documento AS url,
            fecha_publicacion AS published_on,
            vigente_desde AS effective_from,
            vigente_hasta AS effective_until
        FROM current_documents
        WHERE position = 1
        ORDER BY tipo
        """
    )
    try:
        rows = (await session.execute(statement)).mappings().all()
    except Exception as exc:
        # asyncpg puede dejar escapar excepciones propias fuera de SQLAlchemy.
        raise ServiceUnavailableError(
            "DATABASE_UNAVAILABLE", "No pudimos consultar los documentos legales."
        ) from exc

    return [LegalDocument.model_validate(row) for row in rows]
