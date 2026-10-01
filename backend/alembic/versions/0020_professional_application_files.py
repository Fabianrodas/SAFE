"""Store scanned professional application uploads as private object metadata."""

from collections.abc import Sequence

from alembic import op

revision: str = "0020_prof_app_files"
down_revision: str | None = "0019_marketplace_payment"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("ALTER TABLE public.postulacion_profesional ALTER COLUMN cv_url DROP NOT NULL")
    op.execute(
        "CREATE TABLE public.postulacion_archivo ("
        "archivo_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"
        "postulacion_id uuid NOT NULL REFERENCES public.postulacion_profesional(postulacion_id) "
        "ON UPDATE CASCADE ON DELETE CASCADE,"
        "tipo varchar(20) NOT NULL,"
        "storage_key text NOT NULL UNIQUE,"
        "nombre_original varchar(255) NOT NULL,"
        "content_type varchar(100) NOT NULL,"
        "size_bytes bigint NOT NULL,"
        "sha256 char(64) NOT NULL,"
        "scan_status varchar(16) NOT NULL,"
        "scanner varchar(40) NOT NULL,"
        "created_at timestamptz NOT NULL DEFAULT clock_timestamp(),"
        "CONSTRAINT uq_postulacion_archivo_tipo UNIQUE (postulacion_id,tipo),"
        "CONSTRAINT ck_postulacion_archivo_tipo CHECK (tipo IN ('CV','CREDENCIAL','FOTO')),"
        "CONSTRAINT ck_postulacion_archivo_mime CHECK ("
        "(tipo IN ('CV','CREDENCIAL') AND content_type='application/pdf') OR "
        "(tipo='CREDENCIAL' AND content_type IN ('image/jpeg','image/png')) OR "
        "(tipo='FOTO' AND content_type IN ('image/jpeg','image/png'))),"
        "CONSTRAINT ck_postulacion_archivo_size CHECK ("
        "size_bytes > 0 AND ((tipo='FOTO' AND size_bytes<=5242880) OR "
        "(tipo<>'FOTO' AND size_bytes<=10485760))),"
        "CONSTRAINT ck_postulacion_archivo_hash CHECK (sha256 ~ '^[0-9a-f]{64}$'),"
        "CONSTRAINT ck_postulacion_archivo_scan CHECK (scan_status='LIMPIO' AND scanner='CLAMAV'),"
        "CONSTRAINT ck_postulacion_archivo_key CHECK ("
        "left(storage_key,1)<>'/' AND storage_key !~ '(^|/)\\.\\.(/|$)' AND "
        "position('\\' in storage_key)=0)"
        ")"
    )


def downgrade() -> None:
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM public.postulacion_profesional WHERE cv_url IS NULL) THEN "
        "RAISE EXCEPTION 'Cannot downgrade while submitted private application files exist'; "
        "END IF; END $$"
    )
    op.execute("DROP TABLE public.postulacion_archivo")
    op.execute("ALTER TABLE public.postulacion_profesional ALTER COLUMN cv_url SET NOT NULL")
