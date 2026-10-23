"""Privacy-safe aggregate metrics for the administrative dashboard."""

from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

_DASHBOARD_METRICS = text(
    """
    WITH bounds AS (
        SELECT date_trunc(
            'month', timezone('America/Guayaquil', CURRENT_TIMESTAMP)
        )::date AS current_month
    ), months AS (
        SELECT generate_series(
            bounds.current_month - interval '11 months',
            bounds.current_month,
            interval '1 month'
        )::date AS month
        FROM bounds
    ), registration_counts AS (
        SELECT date_trunc(
            'month', timezone('America/Guayaquil', u.created_at)
        )::date AS month, count(*)::integer AS registrations
        FROM public.usuario AS u
        JOIN public.rol AS r ON r.rol_id=u.rol_id AND r.activo
        WHERE u.deleted_at IS NULL
          AND r.codigo IN ('EMPRESA','COLABORADOR')
          AND u.created_at >= (
              SELECT current_month - interval '11 months'
              FROM bounds
          ) AT TIME ZONE 'America/Guayaquil'
        GROUP BY 1
    ), subscription_counts AS (
        SELECT date_trunc(
            'month', timezone('America/Guayaquil', s.created_at)
        )::date AS month, count(*)::integer AS subscriptions
        FROM public.suscripcion AS s
        WHERE s.created_at >= (
              SELECT current_month - interval '11 months'
              FROM bounds
          ) AT TIME ZONE 'America/Guayaquil'
        GROUP BY 1
    )
    SELECT
        (
            SELECT count(*)::integer
            FROM public.usuario AS u
            JOIN public.rol AS r ON r.rol_id=u.rol_id AND r.activo
            WHERE u.deleted_at IS NULL AND u.estado='ACTIVO'
              AND r.codigo IN ('EMPRESA','COLABORADOR')
        ) AS active_users,
        (SELECT count(*)::integer FROM public.empresa) AS registered_companies,
        (
            SELECT count(*)::integer
            FROM public.suscripcion AS s
            WHERE s.estado IN ('PRUEBA','ACTIVA')
              AND s.fecha_inicio <= CURRENT_DATE
              AND (s.fecha_fin IS NULL OR s.fecha_fin >= CURRENT_DATE)
        ) AS active_subscriptions,
        (
            SELECT count(*)::integer
            FROM public.colaborador AS c
            JOIN public.usuario AS u ON u.usuario_id=c.usuario_id
            JOIN public.rol AS r ON r.rol_id=u.rol_id AND r.activo
            WHERE c.estado='ACTIVO' AND u.estado='ACTIVO'
              AND u.deleted_at IS NULL AND r.codigo='COLABORADOR'
        ) AS validated_professionals,
        coalesce(
            jsonb_agg(
                jsonb_build_object(
                    'month', to_char(months.month, 'YYYY-MM'),
                    'registrations', coalesce(registration_counts.registrations, 0),
                    'subscriptions', coalesce(subscription_counts.subscriptions, 0)
                ) ORDER BY months.month
            ),
            '[]'::jsonb
        ) AS monthly
    FROM months
    LEFT JOIN registration_counts USING (month)
    LEFT JOIN subscription_counts USING (month)
    """
)


async def get_admin_dashboard_metrics(session: AsyncSession) -> dict[str, Any]:
    """Read all dashboard totals and monthly buckets with one aggregate query."""

    row = (await session.execute(_DASHBOARD_METRICS)).mappings().one()
    return {
        "totals": {
            "active_users": int(row["active_users"]),
            "registered_companies": int(row["registered_companies"]),
            "active_subscriptions": int(row["active_subscriptions"]),
            "validated_professionals": int(row["validated_professionals"]),
        },
        "monthly": row["monthly"],
    }
