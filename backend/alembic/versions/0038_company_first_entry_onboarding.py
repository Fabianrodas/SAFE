"""Persist the Company tour, mock checkout, and registration handoff."""

from collections.abc import Sequence

from alembic import op

revision: str = "0038_company_onboarding"
down_revision: str | None = "0037_health_methodology"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "CREATE TABLE public.onboarding_empresa ("
        "usuario_id uuid PRIMARY KEY REFERENCES public.usuario(usuario_id) ON DELETE CASCADE,"
        "estado varchar(24) NOT NULL DEFAULT 'PENDIENTE_TOUR',"
        "plan_codigo varchar(20),"
        "tour_completado_en timestamptz,"
        "pago_simulado_en timestamptz,"
        "empresa_id uuid REFERENCES public.empresa(empresa_id) ON DELETE SET NULL,"
        "created_at timestamptz NOT NULL DEFAULT now(),"
        "updated_at timestamptz NOT NULL DEFAULT now(),"
        "CONSTRAINT ck_onboarding_empresa_estado CHECK (estado IN ("
        "'PENDIENTE_TOUR','PENDIENTE_PLAN','PENDIENTE_EMPRESA','COMPLETADO')),"
        "CONSTRAINT ck_onboarding_empresa_plan CHECK (plan_codigo IS NULL OR plan_codigo IN ("
        "'ESENCIAL','CRECIMIENTO','CORPORATIVO')),"
        "CONSTRAINT ck_onboarding_empresa_tour CHECK ("
        "(estado='PENDIENTE_TOUR' AND tour_completado_en IS NULL) OR "
        "(estado<>'PENDIENTE_TOUR' AND tour_completado_en IS NOT NULL)),"
        "CONSTRAINT ck_onboarding_empresa_pago CHECK ("
        "(estado IN ('PENDIENTE_TOUR','PENDIENTE_PLAN') AND pago_simulado_en IS NULL) OR "
        "(estado='PENDIENTE_EMPRESA' AND pago_simulado_en IS NOT NULL) OR "
        "estado='COMPLETADO'),"
        "CONSTRAINT ck_onboarding_empresa_plan_pago CHECK ("
        "(pago_simulado_en IS NULL AND plan_codigo IS NULL) OR "
        "(pago_simulado_en IS NOT NULL AND plan_codigo IS NOT NULL))"
        ")"
    )
    # Accounts that already own a company retain their existing experience. An
    # account without a company is treated as not yet onboarded, including
    # earlier registrations that never finished the company setup.
    op.execute(
        "INSERT INTO public.onboarding_empresa "
        "(usuario_id,estado,tour_completado_en,empresa_id) "
        "SELECT u.usuario_id,"
        "CASE WHEN own.empresa_id IS NULL THEN 'PENDIENTE_TOUR' ELSE 'COMPLETADO' END,"
        "CASE WHEN own.empresa_id IS NULL THEN NULL ELSE now() END,own.empresa_id "
        "FROM public.usuario u JOIN public.rol r USING (rol_id) "
        "LEFT JOIN LATERAL (SELECT e.empresa_id FROM public.empresa e "
        "WHERE e.usuario_id=u.usuario_id ORDER BY e.created_at,e.empresa_id LIMIT 1) own ON true "
        "WHERE r.codigo='EMPRESA' ON CONFLICT (usuario_id) DO NOTHING"
    )


def downgrade() -> None:
    op.execute(
        "DO $$ BEGIN IF EXISTS (SELECT 1 FROM public.onboarding_empresa "
        "WHERE estado IN ('PENDIENTE_TOUR','PENDIENTE_PLAN','PENDIENTE_EMPRESA') "
        "OR pago_simulado_en IS NOT NULL) THEN RAISE EXCEPTION "
        "'Cannot discard an incomplete or simulated Company onboarding'; END IF; END $$"
    )
    op.execute("DROP TABLE public.onboarding_empresa")
