"""Seed the canonical plans, modules, limits and plan entitlements."""

from collections.abc import Sequence

from alembic import op

revision: str = "0007_plan_catalog_entitlements"
down_revision: str | None = "0006_session_active_company"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


PLANS = (
    (
        "73000000-0000-4000-8000-000000000001",
        "ESENCIAL",
        "Plan Esencial",
        "Base financiera y tributaria para una empresa.",
        29,
        7,
        "GENERAL",
        1,
    ),
    (
        "73000000-0000-4000-8000-000000000002",
        "CRECIMIENTO",
        "Plan Crecimiento",
        "Análisis avanzado, simulador y marketplace.",
        59,
        14,
        "PRIORITARIO",
        2,
    ),
    (
        "73000000-0000-4000-8000-000000000003",
        "CORPORATIVO",
        "Plan Corporativo",
        "Capacidad ampliada y acompañamiento prioritario.",
        119,
        14,
        "PRIORITARIO_DEDICADO",
        3,
    ),
)
MODULES = (
    ("74000000-0000-4000-8000-000000000001", "EMPRESAS", "Empresas"),
    ("74000000-0000-4000-8000-000000000002", "FINANZAS", "Finanzas"),
    ("74000000-0000-4000-8000-000000000003", "OBLIGACIONES", "Obligaciones"),
    ("74000000-0000-4000-8000-000000000004", "SIMULADOR", "Simulador"),
    ("74000000-0000-4000-8000-000000000005", "MARKETPLACE", "Marketplace"),
    ("74000000-0000-4000-8000-000000000006", "TUTORIALES", "Tutoriales"),
    ("74000000-0000-4000-8000-000000000007", "NOTIFICACIONES", "Notificaciones"),
    ("74000000-0000-4000-8000-000000000008", "SUSCRIPCIONES", "Suscripciones"),
)
LIMITS = {
    "ESENCIAL": {
        "EMPRESAS": 1,
        "SIMULACIONES_MENSUALES": 5,
        "CONTACTOS_MENSUALES": 0,
        "INFORMES_MENSUALES": 2,
    },
    "CRECIMIENTO": {
        "EMPRESAS": 3,
        "SIMULACIONES_MENSUALES": 20,
        "CONTACTOS_MENSUALES": 5,
        "INFORMES_MENSUALES": 10,
    },
    "CORPORATIVO": {
        "EMPRESAS": 10,
        "SIMULACIONES_MENSUALES": 999,
        "CONTACTOS_MENSUALES": 20,
        "INFORMES_MENSUALES": 999,
    },
}
PLAN_MODULES = {
    "ESENCIAL": (
        "EMPRESAS",
        "FINANZAS",
        "OBLIGACIONES",
        "TUTORIALES",
        "NOTIFICACIONES",
        "SUSCRIPCIONES",
    ),
    "CRECIMIENTO": (
        "EMPRESAS",
        "FINANZAS",
        "OBLIGACIONES",
        "SIMULADOR",
        "MARKETPLACE",
        "TUTORIALES",
        "NOTIFICACIONES",
        "SUSCRIPCIONES",
    ),
    "CORPORATIVO": (
        "EMPRESAS",
        "FINANZAS",
        "OBLIGACIONES",
        "SIMULADOR",
        "MARKETPLACE",
        "TUTORIALES",
        "NOTIFICACIONES",
        "SUSCRIPCIONES",
    ),
}


def upgrade() -> None:
    conn = op.get_bind()
    conn.exec_driver_sql(
        """DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM public.plan
                   WHERE codigo IN ('ESENCIAL','CRECIMIENTO','CORPORATIVO')
                   OR plan_id IN ('73000000-0000-4000-8000-000000000001',
                                  '73000000-0000-4000-8000-000000000002',
                                  '73000000-0000-4000-8000-000000000003'))
        THEN RAISE EXCEPTION 'UE-S3-01 plan codes or reserved IDs already exist'; END IF;
        IF EXISTS (SELECT 1 FROM public.modulo WHERE codigo IN
          ('EMPRESAS','FINANZAS','OBLIGACIONES','SIMULADOR','MARKETPLACE','TUTORIALES','NOTIFICACIONES','SUSCRIPCIONES')
          OR modulo_id BETWEEN '74000000-0000-4000-8000-000000000001'::uuid
                           AND '74000000-0000-4000-8000-000000000008'::uuid)
        THEN RAISE EXCEPTION 'UE-S3-01 module codes or reserved IDs already exist'; END IF;
        END $$"""
    )
    for row in PLANS:
        conn.exec_driver_sql(
            "INSERT INTO public.plan "
            "(plan_id,codigo,nombre,descripcion,precio_mensual,moneda,dias_prueba,nivel_soporte,"
            "renovacion_automatica_default,orden_visualizacion,activo) "
            "VALUES (%s,%s,%s,%s,%s,'USD',%s,%s,true,%s,true)",
            row,
        )
    for module_row in MODULES:
        conn.exec_driver_sql(
            "INSERT INTO public.modulo (modulo_id,codigo,nombre,activo) VALUES (%s,%s,%s,true)",
            module_row,
        )
    for plan_code, module_codes in PLAN_MODULES.items():
        for module_code in module_codes:
            conn.exec_driver_sql(
                "INSERT INTO public.plan_modulo (plan_id,modulo_id,habilitado) "
                "SELECT p.plan_id,m.modulo_id,true FROM public.plan p CROSS JOIN public.modulo m "
                "WHERE p.codigo=%s AND m.codigo=%s ON CONFLICT (plan_id,modulo_id) DO NOTHING",
                (plan_code, module_code),
            )
    for plan_code, values in LIMITS.items():
        for limit_code, value in values.items():
            conn.exec_driver_sql(
                "INSERT INTO public.plan_limite (plan_id,tipo_limite,valor_limite,activo) "
                "SELECT plan_id,%s,%s,true FROM public.plan WHERE codigo=%s "
                "ON CONFLICT (plan_id,tipo_limite) DO NOTHING",
                (limit_code, value, plan_code),
            )
    conn.exec_driver_sql(
        """DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM public.plan p WHERE p.plan_id IN (
          '73000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000002',
          '73000000-0000-4000-8000-000000000003') AND (
          (SELECT count(*) FROM public.plan_limite l WHERE l.plan_id=p.plan_id AND l.activo)<>4 OR
          (SELECT count(*) FROM public.plan_modulo pm JOIN public.modulo m USING(modulo_id)
           WHERE pm.plan_id=p.plan_id AND pm.habilitado AND m.activo)<6))
        THEN RAISE EXCEPTION 'UE-S3-01 plan catalog is incomplete'; END IF;
        END $$"""
    )


def downgrade() -> None:
    conn = op.get_bind()
    conn.exec_driver_sql(
        """DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM public.suscripcion s JOIN public.plan p USING(plan_id)
          WHERE p.codigo IN ('ESENCIAL','CRECIMIENTO','CORPORATIVO'))
        THEN RAISE EXCEPTION 'Cannot remove UE-S3-01 plans referenced by subscriptions'; END IF;
        IF EXISTS (SELECT 1 FROM public.plan_modulo pm JOIN public.modulo m USING(modulo_id)
          WHERE m.modulo_id BETWEEN '74000000-0000-4000-8000-000000000001'::uuid
                                AND '74000000-0000-4000-8000-000000000008'::uuid
            AND pm.plan_id NOT IN ('73000000-0000-4000-8000-000000000001',
                                   '73000000-0000-4000-8000-000000000002',
                                   '73000000-0000-4000-8000-000000000003'))
        THEN RAISE EXCEPTION 'Cannot remove UE-S3-01 modules used by another plan'; END IF;
        END $$"""
    )
    conn.exec_driver_sql(
        "DELETE FROM public.plan_limite WHERE plan_id IN "
        "('73000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000002',"
        "'73000000-0000-4000-8000-000000000003')"
    )
    conn.exec_driver_sql(
        "DELETE FROM public.plan_modulo WHERE plan_id IN "
        "('73000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000002',"
        "'73000000-0000-4000-8000-000000000003')"
    )
    conn.exec_driver_sql(
        "DELETE FROM public.plan WHERE plan_id IN "
        "('73000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000002',"
        "'73000000-0000-4000-8000-000000000003')"
    )
    conn.exec_driver_sql(
        "DELETE FROM public.modulo WHERE modulo_id BETWEEN "
        "'74000000-0000-4000-8000-000000000001'::uuid AND "
        "'74000000-0000-4000-8000-000000000008'::uuid"
    )
