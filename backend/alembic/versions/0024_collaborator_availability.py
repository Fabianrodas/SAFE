"""Version and exclude overlapping recurring collaborator availability."""

from alembic import op

from app.db.migration_guards import refuse_downgrade_if

revision = "0024_collaborator_availability"
down_revision = "0023_collaborator_services"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE public.colaborador "
        "ADD COLUMN availability_version bigint NOT NULL DEFAULT 0, "
        "ADD CONSTRAINT ck_colaborador_availability_version_nonnegative "
        "CHECK (availability_version >= 0)"
    )
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM public.horario_disponibilidad a "
        "JOIN public.horario_disponibilidad b "
        "ON a.colaborador_id=b.colaborador_id AND a.dia_semana=b.dia_semana "
        "AND a.horario_id < b.horario_id AND a.activo AND b.activo "
        "AND tsrange(date '2000-01-03' + a.hora_inicio, "
        "date '2000-01-03' + a.hora_fin, '[)') && "
        "tsrange(date '2000-01-03' + b.hora_inicio, "
        "date '2000-01-03' + b.hora_fin, '[)')) THEN "
        "RAISE EXCEPTION 'Cannot add recurring availability exclusion: "
        "existing active windows overlap'; "
        "END IF; END $$"
    )
    op.execute(
        "ALTER TABLE public.horario_disponibilidad "
        "ADD CONSTRAINT ex_horario_disponibilidad_sin_solapamiento "
        "EXCLUDE USING gist (colaborador_id WITH =, dia_semana WITH =, "
        "tsrange(date '2000-01-03' + hora_inicio, "
        "date '2000-01-03' + hora_fin, '[)') WITH &&) "
        "WHERE (activo) DEFERRABLE INITIALLY DEFERRED"
    )


def downgrade() -> None:
    refuse_downgrade_if(
        "colaborador",
        "availability_version <> 0",
    )
    op.execute(
        "ALTER TABLE public.horario_disponibilidad "
        "DROP CONSTRAINT ex_horario_disponibilidad_sin_solapamiento"
    )
    op.execute(
        "ALTER TABLE public.colaborador "
        "DROP CONSTRAINT ck_colaborador_availability_version_nonnegative, "
        "DROP COLUMN availability_version"
    )
