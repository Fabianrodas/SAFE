"""Documentos legales publicados disponibles sin autenticación."""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.errors import ServiceUnavailableError
from app.modules.legal.documents import LegalDocument, current_legal_documents

router = APIRouter(tags=["legal"])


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
    return await current_legal_documents(session)
