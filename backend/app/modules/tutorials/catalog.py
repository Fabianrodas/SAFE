"""Read-only company tutorial catalog."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError


async def list_company_tutorials(session: AsyncSession, user_id: UUID) -> list[dict[str, object]]:
    role = await session.scalar(
        text(
            "SELECT r.codigo FROM public.usuario u "
            "JOIN public.rol r USING (rol_id) "
            "WHERE u.usuario_id=:user_id AND u.estado='ACTIVO' AND u.deleted_at IS NULL"
        ),
        {"user_id": user_id},
    )
    if role != "EMPRESA":
        raise ForbiddenError("TUTORIALS_FORBIDDEN", "Esta biblioteca es para cuentas Empresa.")

    rows = (
        await session.execute(
            text(
                "SELECT video_tutorial_id,titulo,descripcion,categoria,url_video,url_miniatura,"
                "duracion_segundos,orden_visualizacion,published_at "
                "FROM public.video_tutorial "
                "WHERE estado='PUBLICADO' AND audiencia='EMPRESA' "
                "ORDER BY orden_visualizacion,titulo,video_tutorial_id LIMIT 200"
            )
        )
    ).mappings()

    tutorials: list[dict[str, object]] = []
    for row in rows:
        video_url = str(row["url_video"]).strip()
        tutorials.append(
            {
                "id": str(row["video_tutorial_id"]),
                "titulo": row["titulo"],
                "descripcion": row["descripcion"] or "",
                "categoria": row["categoria"],
                "url_video": video_url or None,
                "url_miniatura": row["url_miniatura"],
                "duracion_segundos": row["duracion_segundos"],
                "orden_visualizacion": row["orden_visualizacion"],
                "published_at": row["published_at"].isoformat() if row["published_at"] else None,
                "estado": "PUBLICADO",
                "audiencia": "EMPRESA",
                "recurso_disponible": bool(video_url),
            }
        )
    return tutorials
