"""Add session-bound administrator permissions and TOTP step-up state."""

from collections.abc import Sequence

from alembic import op

revision: str = "0027_admin_step_up"
down_revision: str | None = "0026_col_notif_prefs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM public.permiso WHERE codigo='ADMIN_ACCESS') THEN "
        "RAISE EXCEPTION 'ADMIN_ACCESS already exists; refusing to adopt preexisting permission'; "
        "END IF; END $$"
    )
    op.execute(
        "ALTER TABLE public.sesion_usuario "
        "ADD COLUMN admin_step_up_at timestamptz NULL, "
        "ADD COLUMN admin_step_up_attempts smallint NOT NULL DEFAULT 0, "
        "ADD COLUMN admin_step_up_locked_until timestamptz NULL, "
        "ADD CONSTRAINT ck_sesion_admin_step_up_attempts "
        "CHECK (admin_step_up_attempts BETWEEN 0 AND 5)"
    )
    op.execute(
        "INSERT INTO public.permiso (codigo,nombre,descripcion,activo) "
        "VALUES ('ADMIN_ACCESS','Acceso administrativo',"
        "'Acceso base a las funciones administrativas de SAFE.',true)"
    )
    op.execute(
        "INSERT INTO public.rol_permiso (rol_id,permiso_id) "
        "SELECT r.rol_id,p.permiso_id FROM public.rol r "
        "JOIN public.permiso p ON p.codigo='ADMIN_ACCESS' "
        "WHERE r.codigo='ADMIN' AND r.activo "
        "ON CONFLICT (rol_id,permiso_id) DO NOTHING"
    )


def downgrade() -> None:
    op.execute(
        "DELETE FROM public.rol_permiso rp USING public.rol r,public.permiso p "
        "WHERE rp.rol_id=r.rol_id AND rp.permiso_id=p.permiso_id "
        "AND r.codigo='ADMIN' AND p.codigo='ADMIN_ACCESS'"
    )
    op.execute("DELETE FROM public.permiso WHERE codigo='ADMIN_ACCESS'")
    op.execute(
        "ALTER TABLE public.sesion_usuario "
        "DROP CONSTRAINT ck_sesion_admin_step_up_attempts, "
        "DROP COLUMN admin_step_up_at, "
        "DROP COLUMN admin_step_up_attempts, "
        "DROP COLUMN admin_step_up_locked_until"
    )
