"""PROD-07 migration recovery behavior."""

from __future__ import annotations

from contextlib import contextmanager
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from types import ModuleType
from typing import Any

MIGRATION_PATH = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "0032_collaborator_response_window_index.py"
)


def _load_migration() -> ModuleType:
    spec = spec_from_file_location("prod07_response_window_migration", MIGRATION_PATH)
    assert spec is not None and spec.loader is not None
    migration = module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def test_upgrade_rebuilds_invalid_concurrent_index(monkeypatch) -> None:
    migration = _load_migration()
    operations: list[tuple[str, dict[str, Any]]] = []

    class Result:
        def mappings(self) -> Result:
            return self

        def one_or_none(self) -> dict[str, Any]:
            return {"indisvalid": False, "definition": None}

    class Connection:
        def execute(self, statement, parameters):
            assert parameters == {"index_name": migration._INDEX_NAME}
            return Result()

    class Context:
        @contextmanager
        def autocommit_block(self):
            yield

    class FakeOperations:
        def get_bind(self):
            return Connection()

        def get_context(self):
            return Context()

        def drop_index(self, name, **kwargs):
            operations.append(("drop", {"name": name, **kwargs}))

        def create_index(self, name, table, columns, **kwargs):
            operations.append(
                ("create", {"name": name, "table": table, "columns": columns, **kwargs})
            )

    monkeypatch.setattr(migration, "op", FakeOperations())
    migration.upgrade()

    assert [action for action, _ in operations] == ["drop", "create"]
    assert operations[0][1]["postgresql_concurrently"] is True
    assert operations[1][1]["postgresql_concurrently"] is True
    assert operations[1][1]["columns"] == ["colaborador_id", "fecha_respuesta"]
