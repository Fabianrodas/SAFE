"""Datos mínimos de roles y documentos legales desde una DB vacía."""

from sqlalchemy import text
from sqlalchemy.engine import Connection


def test_baseline_seed_contains_expected_roles_and_current_legal_documents(
    sync_connection: Connection,
) -> None:
    roles = set(
        sync_connection.execute(
            text(
                "SELECT codigo FROM public.rol WHERE codigo IN ('ADMIN', 'EMPRESA', 'COLABORADOR')"
            )
        ).scalars()
    )
    documents = {
        row.tipo: (row.estado, row.url_documento)
        for row in sync_connection.execute(
            text(
                "SELECT tipo, estado, url_documento FROM public.documento_legal "
                "WHERE tipo IN ('TERMINOS', 'PRIVACIDAD')"
            )
        )
    }

    assert roles == {"ADMIN", "EMPRESA", "COLABORADOR"}
    assert documents == {
        "TERMINOS": ("PUBLICADO", "/terminos"),
        "PRIVACIDAD": ("PUBLICADO", "/privacidad"),
    }
