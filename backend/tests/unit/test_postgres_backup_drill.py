import os
from unittest.mock import MagicMock

import pytest
from sqlalchemy.engine import make_url

from scripts import postgres_backup_drill
from scripts.postgres_backup_drill import (
    _clean_libpq_environment,
    _initdb_command,
    _postgres_environment,
    _source_connection_parameters,
    _start_postgres_command,
    _temporary_restore_paths,
    archive_private_files,
    validate_source_url,
)


def test_backup_drill_only_accepts_local_safe_test_database() -> None:
    url = make_url("postgresql://safe_app:secret@127.0.0.1:5432/safe_test")

    validate_source_url(url)


def test_backup_drill_rejects_other_databases() -> None:
    url = make_url("postgresql://safe_app:secret@127.0.0.1:5432/safe_dev")

    with pytest.raises(ValueError, match="safe_test"):
        validate_source_url(url)


def test_backup_drill_rejects_remote_database_hosts() -> None:
    url = make_url("postgresql://safe_app:secret@db.example.test:5432/safe_test")

    with pytest.raises(ValueError, match="loopback"):
        validate_source_url(url)


def test_backup_drill_rejects_connection_overrides() -> None:
    url = make_url("postgresql://safe_app:secret@127.0.0.1:5432/safe_test?hostaddr=192.0.2.10")

    with pytest.raises(ValueError, match="parámetros"):
        validate_source_url(url)


def test_backup_environment_drops_libpq_overrides(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PGHOSTADDR", "192.0.2.10")
    monkeypatch.setenv("PGSERVICE", "remote-prod")
    url = make_url("postgresql://safe_app:secret@127.0.0.1:5432/safe_test")

    env = _postgres_environment(url)

    assert env["PGHOST"] == "127.0.0.1"
    assert "PGHOSTADDR" not in env
    assert "PGSERVICE" not in env


def test_temporary_postgres_start_redirects_server_log(tmp_path) -> None:
    command = _start_postgres_command(
        executable="/usr/bin/pg_ctl",
        data_dir=tmp_path / "data",
        socket_dir=tmp_path / "socket",
        port=54321,
        log_path=tmp_path / "postgres.log",
    )

    assert command[0] == "/usr/bin/pg_ctl"
    assert "--log" in command
    assert str(tmp_path / "postgres.log") in command


def test_temporary_postgres_can_bind_only_loopback_for_windows(tmp_path) -> None:
    command = _start_postgres_command(
        executable="C:/PostgreSQL/bin/pg_ctl.exe",
        data_dir=tmp_path / "data",
        socket_dir=tmp_path / "socket",
        port=54321,
        log_path=tmp_path / "postgres.log",
        host="127.0.0.1",
    )

    options = command[command.index("--options") + 1]
    assert "listen_addresses=127.0.0.1" in options
    assert "unix_socket_directories" not in options


def test_temporary_postgres_allows_auth_only_for_loopback_tcp(tmp_path) -> None:
    command = _initdb_command(
        executable="C:/PostgreSQL/bin/initdb.exe", data_dir=tmp_path / "data", host_auth="trust"
    )

    assert "--auth-host=trust" in command


def test_temporary_postgres_init_uses_stable_locale(tmp_path) -> None:
    command = _initdb_command(executable="/usr/bin/initdb", data_dir=tmp_path / "data")

    assert command[0] == "/usr/bin/initdb"
    assert "--locale=C" in command
    assert "--encoding=UTF8" in command


def test_restore_paths_are_sibling_directories_under_private_backup_dir(tmp_path) -> None:
    with _temporary_restore_paths(tmp_path) as (data_dir, socket_dir):
        assert data_dir.parent == tmp_path
        assert not data_dir.exists()
        assert socket_dir.parent == tmp_path
        assert socket_dir.is_dir()

    assert not data_dir.exists()
    assert not socket_dir.exists()


def test_source_count_connection_pins_loopback_despite_pg_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("PGHOSTADDR", "192.0.2.10")
    monkeypatch.setenv("PGSERVICE", "remote-prod")
    url = make_url("postgresql://safe_app:secret@127.0.0.1:5432/safe_test")

    parameters = _source_connection_parameters(url)

    assert parameters["host"] == "127.0.0.1"
    assert parameters["hostaddr"] == "127.0.0.1"
    assert "service" not in parameters


def test_psycopg_connection_temporarily_clears_pg_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("PGHOSTADDR", "192.0.2.10")
    monkeypatch.setenv("PGSERVICE", "remote-prod")

    with _clean_libpq_environment():
        assert "PGHOSTADDR" not in os.environ
        assert "PGSERVICE" not in os.environ

    assert os.environ["PGHOSTADDR"] == "192.0.2.10"
    assert os.environ["PGSERVICE"] == "remote-prod"


def test_private_files_are_archived_next_to_the_dump(tmp_path) -> None:
    import tarfile

    source = tmp_path / "uploads"
    (source / "app").mkdir(parents=True)
    (source / "app" / "cv.pdf").write_bytes(b"%PDF")
    backup = tmp_path / "backup"
    backup.mkdir()

    archive = archive_private_files(source, backup, "stamp")

    assert archive is not None and archive.parent == backup
    with tarfile.open(archive) as bundle:
        assert "./app/cv.pdf" in bundle.getnames()
    assert archive_private_files(tmp_path / "missing", backup, "x") is None


def test_count_and_dump_use_one_snapshot_while_exporting_transaction_is_open(
    monkeypatch: pytest.MonkeyPatch, tmp_path
) -> None:
    connection = MagicMock()
    connection.__enter__.return_value = connection
    connection.execute.return_value.fetchone.return_value = ("safe_test", "snapshot-prueba")
    counts = {"public.empresa": 17}
    archive = tmp_path / "fixture.dump"

    def dump(command: list[str], *, env: dict[str, str]) -> str:
        connection.__exit__.assert_not_called()
        connection.execute.assert_any_call(
            "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"
        )
        assert "--snapshot=snapshot-prueba" in command
        assert f"--file={archive}" in command
        assert env["PGDATABASE"] == "safe_test"
        return ""

    monkeypatch.setattr(postgres_backup_drill.psycopg, "connect", lambda **_options: connection)
    count_tables = MagicMock(return_value=counts)
    monkeypatch.setattr(postgres_backup_drill, "_table_counts", count_tables)
    monkeypatch.setattr(postgres_backup_drill, "_run", dump)

    url = make_url("postgresql://test@127.0.0.1/safe_test")
    assert postgres_backup_drill._dump_source_snapshot(url, "pg_dump", archive) == counts
    count_tables.assert_called_once_with(connection)
    connection.__exit__.assert_called_once()
