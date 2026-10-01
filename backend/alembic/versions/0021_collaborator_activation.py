"""Add single-use professional collaborator account activation tokens."""

from collections.abc import Sequence

from alembic import op

revision: str = "0021_collaborator_activation"
down_revision: str | None = "0020_prof_app_files"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TYPE public.tipo_token_enum ADD VALUE 'ACTIVACION_COLABORADOR'")


def downgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM public.token_usuario "
        "WHERE tipo::text='ACTIVACION_COLABORADOR') THEN "
        "RAISE EXCEPTION 'Cannot downgrade while collaborator activation tokens exist'; "
        "END IF; END $$"
    )
    op.execute("ALTER TYPE public.tipo_token_enum RENAME TO tipo_token_enum_old")
    op.execute(
        "CREATE TYPE public.tipo_token_enum AS ENUM ('VERIFICACION_CORREO','RECUPERACION_PASSWORD')"
    )
    op.execute(
        "ALTER TABLE public.token_usuario ALTER COLUMN tipo TYPE public.tipo_token_enum "
        "USING tipo::text::public.tipo_token_enum"
    )
    op.execute("DROP TYPE public.tipo_token_enum_old")
