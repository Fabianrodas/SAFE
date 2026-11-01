"""Index collaborator dashboard response windows without scanning full history."""

import re
from collections.abc import Sequence

from alembic import op
from sqlalchemy import text

revision: str = "0032_collab_response_window_idx"
down_revision: str | None = "0031_admin_ops_audit_indexes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_INDEX_NAME = "idx_solicitud_colaborador_fecha_respuesta"
_INDEX_STATE = text(
    "SELECT index_state.indisvalid, pg_get_indexdef(index_class.oid) AS definition "
    "FROM pg_class AS index_class "
    "JOIN pg_namespace AS index_schema ON index_schema.oid=index_class.relnamespace "
    "JOIN pg_index AS index_state ON index_state.indexrelid=index_class.oid "
    "JOIN pg_class AS table_class ON table_class.oid=index_state.indrelid "
    "JOIN pg_namespace AS table_schema ON table_schema.oid=table_class.relnamespace "
    "WHERE index_schema.nspname='public' AND index_class.relname=:index_name "
    "AND table_schema.nspname='public' AND table_class.relname='solicitud_contacto'"
)
_EXPECTED_INDEX_DEFINITION = (
    "createindexidx_solicitud_colaborador_fecha_respuestaonpublic.solicitud_contacto"
    "usingbtree(colaborador_id,fecha_respuesta)where(fecha_respuestaisnotnull)"
)


def upgrade() -> None:
    # Concurrent creation avoids blocking writes. Recover an invalid index left
    # by an interrupted concurrent build before retrying this revision.
    existing_index = (
        op.get_bind().execute(_INDEX_STATE, {"index_name": _INDEX_NAME}).mappings().one_or_none()
    )
    if existing_index is not None and existing_index["indisvalid"] is True:
        definition = re.sub(r"\s+", "", existing_index["definition"].lower().replace('"', ""))
        if definition != _EXPECTED_INDEX_DEFINITION:
            raise RuntimeError(
                f"El índice {_INDEX_NAME} existe con una definición incompatible. "
                "Revise el esquema antes de continuar la migración."
            )
        return
    is_valid = existing_index["indisvalid"] if existing_index is not None else None
    with op.get_context().autocommit_block():
        if is_valid is False:
            op.drop_index(
                _INDEX_NAME,
                table_name="solicitud_contacto",
                schema="public",
                postgresql_concurrently=True,
            )
        op.create_index(
            _INDEX_NAME,
            "solicitud_contacto",
            ["colaborador_id", "fecha_respuesta"],
            schema="public",
            postgresql_where=text("fecha_respuesta IS NOT NULL"),
            postgresql_concurrently=True,
        )


def downgrade() -> None:
    # Keep downgrade transactional so a later failed downgrade rolls this back
    # together with alembic_version instead of leaving schema/version divergent.
    op.drop_index(
        _INDEX_NAME,
        table_name="solicitud_contacto",
        schema="public",
    )
