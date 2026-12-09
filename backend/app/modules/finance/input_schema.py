"""Build the financial input schema from active concepts and company clusters."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, ForbiddenError


async def get_company_input_schema(
    session: AsyncSession, user_id: UUID, session_id: UUID, active_company_id: UUID | None
) -> dict[str, object]:
    context = (
        (
            await session.execute(
                text(
                    "SELECT role.codigo AS role, company.empresa_id, "
                    "cluster.cluster_id AS cluster_id, cluster.codigo AS cluster "
                    "FROM public.usuario user_account "
                    "JOIN public.rol role ON role.rol_id=user_account.rol_id AND role.activo "
                    "JOIN public.sesion_usuario user_session "
                    "ON user_session.sesion_id=:session_id "
                    "AND user_session.usuario_id=user_account.usuario_id "
                    "AND NOT user_session.revocada AND user_session.fecha_cierre IS NULL "
                    "AND user_session.fecha_expiracion>now() "
                    "LEFT JOIN public.empresa company "
                    "ON company.empresa_id=:active_company_id "
                    "AND company.usuario_id=user_account.usuario_id AND company.estado='ACTIVA' "
                    "LEFT JOIN public.actividad_economica activity "
                    "ON activity.actividad_economica_id=company.actividad_economica_id "
                    "LEFT JOIN public.cluster_industria cluster "
                    "ON cluster.cluster_id=activity.cluster_predeterminado_id "
                    "WHERE user_account.usuario_id=:user_id AND user_account.estado='ACTIVO' "
                    "AND user_account.deleted_at IS NULL"
                ),
                {
                    "user_id": user_id,
                    "session_id": session_id,
                    "active_company_id": active_company_id,
                },
            )
        )
        .mappings()
        .one_or_none()
    )
    if context is None or context["role"] != "EMPRESA":
        raise ForbiddenError(
            "FINANCIAL_SCHEMA_FORBIDDEN", "Solo una cuenta Empresa puede consultar este esquema."
        )
    if context["empresa_id"] is None:
        raise ConflictError("COMPANY_REQUIRED", "Selecciona una empresa activa para continuar.")

    rows = (
        await session.execute(
            text(
                "SELECT concept.concepto_financiero_id,concept.codigo,concept.nombre,"
                "concept.descripcion,concept.bloque,concept.tipo_dato,concept.unidad,"
                "(concept.obligatorio OR "
                "COALESCE(cluster_concept.obligatorio,false)) AS obligatorio,"
                "concept.regla_validacion,concept.orden_visualizacion "
                "FROM public.concepto_financiero concept "
                "LEFT JOIN public.cluster_concepto_financiero cluster_concept "
                "ON cluster_concept.concepto_financiero_id=concept.concepto_financiero_id "
                "AND cluster_concept.cluster_id=:cluster_id "
                "WHERE concept.activo AND (concept.es_universal OR "
                "cluster_concept.cluster_concepto_id IS NOT NULL) "
                "ORDER BY CASE concept.bloque WHEN 'ACTIVO' THEN 1 WHEN 'PASIVO' THEN 2 "
                "WHEN 'PATRIMONIO' THEN 3 WHEN 'INGRESO' THEN 4 WHEN 'COSTO' THEN 5 "
                "WHEN 'GASTO' THEN 6 WHEN 'FLUJO_EFECTIVO' THEN 7 ELSE 8 END,"
                "concept.orden_visualizacion,concept.codigo"
            ),
            {"cluster_id": context["cluster_id"]},
        )
    ).mappings()
    concepts: list[dict[str, object]] = []
    for row in rows:
        concepts.append(
            {
                "id": str(row["concepto_financiero_id"]),
                "codigo": row["codigo"],
                "nombre": row["nombre"],
                "descripcion": row["descripcion"],
                "bloque": str(row["bloque"]),
                "tipo_dato": str(row["tipo_dato"]),
                "unidad": row["unidad"],
                "obligatorio": bool(row["obligatorio"]),
                "regla_validacion": dict(row["regla_validacion"] or {}),
                "orden_visualizacion": int(row["orden_visualizacion"]),
            }
        )
    return {
        "empresa_id": str(context["empresa_id"]),
        "cluster": context["cluster"],
        "conceptos": concepts,
    }
