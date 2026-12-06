"""Privacy-safe aggregate metrics for the administrative dashboard."""

from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

_DASHBOARD_METRICS = text(
    """
    WITH bounds AS (
        SELECT date_trunc(
            'month', timezone('America/Guayaquil', CURRENT_TIMESTAMP)
        )::date AS current_month,
        CURRENT_TIMESTAMP - interval '30 days' AS mature_before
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
        )::date AS month,
        count(*) FILTER (WHERE r.codigo IN ('EMPRESA','COLABORADOR'))::integer AS registrations,
        count(*) FILTER (
            WHERE r.codigo='EMPRESA' AND u.created_at <= (SELECT mature_before FROM bounds)
        )::integer AS eligible_company_registrations
        FROM public.usuario AS u
        JOIN public.rol AS r ON r.rol_id=u.rol_id AND r.activo
        WHERE u.deleted_at IS NULL
          AND r.codigo IN ('EMPRESA','COLABORADOR')
          AND u.created_at >= (
              SELECT current_month - interval '11 months' FROM bounds
          ) AT TIME ZONE 'America/Guayaquil'
        GROUP BY 1
    ), paid_subscription_counts AS (
        SELECT date_trunc(
            'month', timezone('America/Guayaquil', p.fecha_confirmacion)
        )::date AS month, count(DISTINCT p.suscripcion_id)::integer AS subscriptions
        FROM public.pago p
        CROSS JOIN bounds
        WHERE p.tipo_pago='SUSCRIPCION' AND p.estado='APROBADO'
          AND p.proveedor<>'SAFE_MOCK' AND p.fecha_confirmacion IS NOT NULL
          AND p.fecha_confirmacion >= (
              bounds.current_month - interval '11 months'
          ) AT TIME ZONE 'America/Guayaquil'
        GROUP BY 1
    ), simulated_subscription_counts AS (
        SELECT date_trunc(
            'month', timezone('America/Guayaquil', p.fecha_confirmacion)
        )::date AS month, count(DISTINCT p.suscripcion_id)::integer AS subscriptions
        FROM public.pago p
        CROSS JOIN bounds
        WHERE p.tipo_pago='SUSCRIPCION' AND p.estado='APROBADO'
          AND p.proveedor='SAFE_MOCK' AND p.fecha_confirmacion IS NOT NULL
          AND p.fecha_confirmacion >= (
              bounds.current_month - interval '11 months'
          ) AT TIME ZONE 'America/Guayaquil'
        GROUP BY 1
    ), trial_subscription_counts AS (
        SELECT date_trunc(
            'month', timezone('America/Guayaquil', s.created_at)
        )::date AS month, count(DISTINCT s.suscripcion_id)::integer AS subscriptions
        FROM public.suscripcion s
        CROSS JOIN bounds
        WHERE s.estado='PRUEBA'
          AND s.created_at >= (
              bounds.current_month - interval '11 months'
          ) AT TIME ZONE 'America/Guayaquil'
        GROUP BY 1
    ), cohort_conversions AS (
        SELECT date_trunc(
            'month', timezone('America/Guayaquil', u.created_at)
        )::date AS month,
        count(DISTINCT u.usuario_id)::integer AS paid_conversions
        FROM public.usuario u
        JOIN public.rol r ON r.rol_id=u.rol_id AND r.codigo='EMPRESA' AND r.activo
        JOIN public.suscripcion s ON s.usuario_id=u.usuario_id
        JOIN public.pago p ON p.suscripcion_id=s.suscripcion_id
        CROSS JOIN bounds
        WHERE u.deleted_at IS NULL
          AND u.created_at <= bounds.mature_before
          AND p.tipo_pago='SUSCRIPCION' AND p.estado='APROBADO'
          AND p.proveedor<>'SAFE_MOCK'
          AND p.fecha_confirmacion >= u.created_at
          AND p.fecha_confirmacion < u.created_at + interval '30 days'
          AND p.fecha_confirmacion <= CURRENT_TIMESTAMP
          AND u.created_at >= (
              bounds.current_month - interval '11 months'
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
            WHERE s.estado='ACTIVA'
              AND s.fecha_inicio <= CURRENT_DATE
              AND (s.fecha_fin IS NULL OR s.fecha_fin >= CURRENT_DATE)
              AND EXISTS (
                  SELECT 1 FROM public.pago p WHERE p.suscripcion_id=s.suscripcion_id
                    AND p.tipo_pago='SUSCRIPCION' AND p.estado='APROBADO'
                    AND p.proveedor<>'SAFE_MOCK'
              )
        ) AS active_subscriptions,
        (
            SELECT count(*)::integer FROM public.suscripcion s
            WHERE s.estado='PRUEBA' AND s.fecha_inicio<=CURRENT_DATE
              AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)
        ) AS trial_subscriptions,
        (
            SELECT count(DISTINCT s.suscripcion_id)::integer
            FROM public.suscripcion s JOIN public.pago p USING (suscripcion_id)
            WHERE s.estado='ACTIVA' AND s.fecha_inicio<=CURRENT_DATE
              AND (s.fecha_fin IS NULL OR s.fecha_fin>=CURRENT_DATE)
              AND p.tipo_pago='SUSCRIPCION' AND p.estado='APROBADO'
              AND p.proveedor='SAFE_MOCK'
        ) AS simulated_subscriptions,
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
                    'eligible_company_registrations',
                    coalesce(registration_counts.eligible_company_registrations, 0),
                    'paid_conversions', coalesce(cohort_conversions.paid_conversions, 0),
                    'paid_subscriptions', coalesce(paid_subscription_counts.subscriptions, 0),
                    'trial_subscriptions', coalesce(trial_subscription_counts.subscriptions, 0),
                    'simulated_subscriptions',
                    coalesce(simulated_subscription_counts.subscriptions, 0)
                ) ORDER BY months.month
            ),
            '[]'::jsonb
        ) AS monthly
    FROM months
    LEFT JOIN registration_counts USING (month)
    LEFT JOIN paid_subscription_counts USING (month)
    LEFT JOIN trial_subscription_counts USING (month)
    LEFT JOIN simulated_subscription_counts USING (month)
    LEFT JOIN cohort_conversions USING (month)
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
            "trial_subscriptions": int(row["trial_subscriptions"]),
            "simulated_subscriptions": int(row["simulated_subscriptions"]),
            "validated_professionals": int(row["validated_professionals"]),
        },
        "monthly": row["monthly"],
    }
