"""Persist Marketplace service and timezone terms for each booking."""

from collections.abc import Sequence

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision: str = "0041_booking_snapshots"
down_revision: str | None = "0040_marketplace_paid_slots"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.solicitud_contacto "
        "ADD COLUMN servicio_nombre_cotizado varchar(160), "
        "ADD COLUMN servicio_descripcion_cotizada text, "
        "ADD COLUMN duracion_cotizada_minutos integer, "
        "ADD COLUMN modalidad_cotizada public.modalidad_atencion_enum, "
        "ADD COLUMN zona_horaria_cotizada varchar(128)"
    )
    op.execute(
        "UPDATE public.solicitud_contacto request SET "
        "servicio_nombre_cotizado=service.nombre, "
        "servicio_descripcion_cotizada=service.descripcion, "
        "duracion_cotizada_minutos=service.duracion_estimada_minutos, "
        "modalidad_cotizada=service.modalidad, "
        "zona_horaria_cotizada=professional.zona_horaria "
        "FROM public.servicio_profesional service, public.colaborador professional "
        "WHERE request.servicio_id=service.servicio_id "
        "AND request.colaborador_id=professional.colaborador_id"
    )
    op.execute(
        "ALTER TABLE public.solicitud_contacto "
        "ADD CONSTRAINT ck_solicitud_duration_snapshot CHECK ("
        "duracion_cotizada_minutos IS NULL OR duracion_cotizada_minutos>0), "
        "ADD CONSTRAINT ck_solicitud_timezone_snapshot CHECK ("
        "zona_horaria_cotizada IS NULL OR length(trim(zona_horaria_cotizada))>0)"
    )
    op.execute(
        "ALTER TABLE public.cita ADD COLUMN zona_horaria varchar(128) "
        "DEFAULT 'America/Guayaquil' NOT NULL"
    )
    op.execute(
        "UPDATE public.cita appointment SET zona_horaria=COALESCE("
        "request.zona_horaria_cotizada,professional.zona_horaria,'America/Guayaquil') "
        "FROM public.solicitud_contacto request "
        "JOIN public.colaborador professional "
        "ON professional.colaborador_id=request.colaborador_id "
        "WHERE appointment.solicitud_contacto_id=request.solicitud_contacto_id"
    )
    op.execute(
        "ALTER TABLE public.cita ADD CONSTRAINT ck_cita_timezone CHECK ("
        "length(trim(zona_horaria))>0)"
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "cita",
        "zona_horaria <> 'America/Guayaquil'",
    )
    refuse_downgrade_if(
        "solicitud_contacto",
        "num_nonnulls(servicio_nombre_cotizado, servicio_descripcion_cotizada, "
        "duracion_cotizada_minutos, modalidad_cotizada, zona_horaria_cotizada) > 0",
    )
    op.execute("ALTER TABLE public.cita DROP CONSTRAINT ck_cita_timezone")
    op.execute("ALTER TABLE public.cita DROP COLUMN zona_horaria")
    op.execute(
        "ALTER TABLE public.solicitud_contacto "
        "DROP CONSTRAINT ck_solicitud_timezone_snapshot, "
        "DROP CONSTRAINT ck_solicitud_duration_snapshot, "
        "DROP COLUMN zona_horaria_cotizada, "
        "DROP COLUMN modalidad_cotizada, "
        "DROP COLUMN duracion_cotizada_minutos, "
        "DROP COLUMN servicio_descripcion_cotizada, "
        "DROP COLUMN servicio_nombre_cotizado"
    )
