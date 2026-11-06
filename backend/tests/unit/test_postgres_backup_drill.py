import os

import pytest
from sqlalchemy.engine import make_url

from scripts.postgres_backup_drill import (
    _clean_libpq_environment,
    _postgres_environment,
    _source_connection_parameters,
    _start_postgres_command,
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
