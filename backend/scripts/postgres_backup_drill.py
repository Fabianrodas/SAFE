"""Create a local safe_test backup and prove it restores into an isolated cluster.

This utility is deliberately limited to the loopback ``safe_test`` database.
It never targets safe_dev, staging, production, or an external database.
"""

from __future__ import annotations

import argparse
import hashlib
import ipaddress
import json
import os
import shutil
import socket
import subprocess
import tempfile
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

import psycopg
from psycopg import sql
from sqlalchemy.engine import URL, make_url

from app.core.config import get_settings


def validate_source_url(url: URL) -> None:
    """Refuse every source except the dedicated local safe_test database."""
    if url.database != "safe_test":
        raise ValueError("El ensayo de backup solo permite la base safe_test")
    try:
        address = ipaddress.ip_address(url.host or "")
    except ValueError as error:
        raise ValueError("El ensayo de backup solo permite hosts loopback") from error
    if not address.is_loopback:
        raise ValueError("El ensayo de backup solo permite hosts loopback")
    if url.query:
        raise ValueError("El ensayo de backup no admite parámetros de conexión")


def _run(command: list[str], *, env: dict[str, str] | None = None, capture: bool = True) -> str:
    # The executable is resolved from the local PostgreSQL installation and every argument is
    # constructed below from fixed flags or private temporary paths.
    stream = subprocess.PIPE if capture else subprocess.DEVNULL
    result = subprocess.run(  # noqa: S603
        command, check=True, stdout=stream, stderr=stream, text=True, env=env, timeout=120
    )
    return result.stdout or ""


def _source_connection_parameters(url: URL) -> dict[str, Any]:
    validate_source_url(url)
    host = str(ipaddress.ip_address(url.host or ""))
    return {
        "dbname": url.database,
        "user": url.username,
        "password": url.password,
        "host": host,
        "hostaddr": host,
        "port": url.port or 5432,
        "sslmode": "disable",
        "connect_timeout": 5,
    }


def _local_connection_parameters(*, host: str | Path, port: int, database: str) -> dict[str, Any]:
    return {
        "dbname": database,
        "user": "postgres",
        "host": str(host),
        "port": port,
        "sslmode": "disable",
        "connect_timeout": 5,
    }


def _initdb_command(
    *, executable: str, data_dir: Path, host_auth: Literal["reject", "trust"] = "reject"
) -> list[str]:
    """Initialize a portable temporary cluster independent of the caller's locale."""
    return [
        executable,
        "--pgdata",
        str(data_dir),
        "--username=postgres",
        "--auth-local=trust",
        f"--auth-host={host_auth}",
        "--no-sync",
        "--locale=C",
        "--encoding=UTF8",
    ]


@contextmanager
def _temporary_restore_paths(backup_dir: Path) -> Iterator[tuple[Path, Path]]:
    """Use sibling paths so Windows initdb can create its data directory directly."""
    with (
        tempfile.TemporaryDirectory(prefix="safe-prod12-restore-", dir=backup_dir) as data_root,
        tempfile.TemporaryDirectory(prefix="safe-prod12-socket-", dir=backup_dir) as socket_root,
    ):
        data_dir = Path(data_root)
        data_dir.rmdir()
        yield data_dir, Path(socket_root)


@contextmanager
def _clean_libpq_environment() -> Iterator[None]:
    """Temporarily remove libpq overrides while making in-process connections."""
    removed = {key: os.environ.pop(key) for key in tuple(os.environ) if key.startswith("PG")}
    try:
        yield
    finally:
        os.environ.update(removed)


def _table_counts(connection: psycopg.Connection[Any]) -> dict[str, int]:
    counts: dict[str, int] = {}
    relations = connection.execute(
        """
            SELECT schemaname, tablename
            FROM pg_tables
            WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
            ORDER BY schemaname, tablename
            """
    ).fetchall()
    for schema_name, table_name in relations:
        row = connection.execute(
            sql.SQL("SELECT count(*) FROM {}.{}").format(
                sql.Identifier(schema_name), sql.Identifier(table_name)
            )
        ).fetchone()
        if row is None:
            raise RuntimeError(f"No se pudo contar la tabla {schema_name}.{table_name}")
        count = row[0]
        counts[f"{schema_name}.{table_name}"] = count
    return counts


def _database_counts(parameters: Mapping[str, Any]) -> dict[str, int]:
    with _clean_libpq_environment(), psycopg.connect(**parameters) as connection:
        return _table_counts(connection)


def _dump_source_snapshot(url: URL, pg_dump: str, archive: Path) -> dict[str, int]:
    """Count and dump rows using the same read-only PostgreSQL snapshot."""
    parameters = _source_connection_parameters(url)
    source_env = _postgres_environment(url)
    with _clean_libpq_environment(), psycopg.connect(**parameters) as connection:
        connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        source = connection.execute("SELECT current_database(), pg_export_snapshot()").fetchone()
        if source is None or source[0] != "safe_test":
            raise RuntimeError("El servidor debe abrir la base safe_test para el respaldo")
        counts = _table_counts(connection)
        _run(
            [
                pg_dump,
                "--format=custom",
                "--no-owner",
                "--no-privileges",
                f"--snapshot={source[1]}",
                f"--file={archive}",
            ],
            env=source_env,
        )
        return counts


def _postgres_environment(url: URL) -> dict[str, str]:
    env = os.environ.copy()
    for key in tuple(env):
        if key.startswith("PG"):
            env.pop(key)
    if url.username:
        env["PGUSER"] = url.username
    if url.password:
        env["PGPASSWORD"] = url.password
    if url.host:
        env["PGHOST"] = url.host
    if url.port:
        env["PGPORT"] = str(url.port)
    if url.database:
        env["PGDATABASE"] = url.database
    return env


def _start_postgres_command(
    *,
    executable: str,
    data_dir: Path,
    socket_dir: Path,
    port: int,
    log_path: Path,
    host: Literal["127.0.0.1"] | None = None,
) -> list[str]:
    if host is None:
        options = (
            "-c listen_addresses='' "
            f"-c unix_socket_directories='{socket_dir}' "
            "-c unix_socket_permissions=0700 "
            f"-p {port}"
        )
    else:
        options = f"-c listen_addresses={host} -p {port}"
    return [
        executable,
        "--pgdata",
        str(data_dir),
        "--options",
        options,
        "--log",
        str(log_path),
        "--wait",
        "start",
    ]


def archive_private_files(source_dir: Path, backup_dir: Path, stamp: str) -> Path | None:
    """Copia comprimida de los archivos privados (postulaciones); la base solo guarda su clave."""
    if not source_dir.is_dir():
        return None
    archive = shutil.make_archive(str(backup_dir / f"private-files-{stamp}"), "gztar", source_dir)
    os.chmod(archive, 0o600)
    return Path(archive)


def run_backup_drill(
    database_url: str, backup_dir: Path, files_dir: Path | None = None
) -> dict[str, object]:
    url = make_url(database_url)
    validate_source_url(url)

    tool_names = ("pg_dump", "pg_restore", "initdb", "pg_ctl", "createdb")
    tools = {name: path for name in tool_names if (path := shutil.which(name)) is not None}
    missing = [name for name in tool_names if name not in tools]
    if missing:
        raise RuntimeError(f"Faltan herramientas PostgreSQL: {', '.join(missing)}")

    # En Windows initdb no siempre puede crear subdirectorios de una ruta 8.3.
    backup_dir = backup_dir.resolve()
    backup_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(backup_dir, 0o700)
    timestamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
    archive_path = backup_dir / f"safe_test-{timestamp}.dump"
    source_counts = _dump_source_snapshot(url, tools["pg_dump"], archive_path)
    os.chmod(archive_path, 0o600)
    files_archive = archive_private_files(files_dir, backup_dir, timestamp) if files_dir else None

    archive_entries = _run([tools["pg_restore"], "--list", str(archive_path)])
    if " TABLE " not in archive_entries or " TABLE DATA " not in archive_entries:
        raise RuntimeError("El dump no contiene tablas y datos restaurables")

    checksum = hashlib.sha256(archive_path.read_bytes()).hexdigest()
    manifest_path = archive_path.with_suffix(".sha256")
    manifest_path.write_text(f"{checksum}  {archive_path.name}\n", encoding="utf-8")
    os.chmod(manifest_path, 0o600)

    # El token restringido de PostgreSQL en Windows necesita los permisos heredados
    # del temporal del usuario. El directorio privado del respaldo conserva sus permisos.
    restore_root = Path(tempfile.gettempdir()).resolve() if os.name == "nt" else backup_dir
    with _temporary_restore_paths(restore_root) as (data_dir, socket_dir):
        tcp_host: Literal["127.0.0.1"] | None = "127.0.0.1" if os.name == "nt" else None
        _run(
            _initdb_command(
                executable=tools["initdb"],
                data_dir=data_dir,
                host_auth="trust" if tcp_host is not None else "reject",
            )
        )

        with socket.socket() as reservation:
            reservation.bind(("127.0.0.1", 0))
            port = reservation.getsockname()[1]

        server_log = (data_dir if tcp_host else socket_dir) / "postgres.log"
        server_start_attempted = False
        try:
            server_start_attempted = True
            _run(
                _start_postgres_command(
                    executable=tools["pg_ctl"],
                    data_dir=data_dir,
                    socket_dir=socket_dir,
                    port=port,
                    log_path=server_log,
                    host=tcp_host,
                ),
                # En Windows el servidor puede heredar los pipes y dejarlos abiertos.
                capture=tcp_host is None,
            )
            connection_host = tcp_host or str(socket_dir)
            restore_env = {
                key: value for key, value in os.environ.items() if not key.startswith("PG")
            }
            restore_env.update(
                {"PGHOST": connection_host, "PGPORT": str(port), "PGUSER": "postgres"}
            )
            _run([tools["createdb"], "--maintenance-db=postgres", "safe_restore"], env=restore_env)
            _run(
                [
                    tools["pg_restore"],
                    "--exit-on-error",
                    "--no-owner",
                    "--no-privileges",
                    "--dbname=safe_restore",
                    str(archive_path),
                ],
                env=restore_env,
            )
            restored_counts = _database_counts(
                _local_connection_parameters(
                    host=connection_host, port=port, database="safe_restore"
                )
            )
        finally:
            if server_start_attempted:
                status = subprocess.run(  # noqa: S603
                    [tools["pg_ctl"], "--pgdata", str(data_dir), "status"],
                    check=False,
                    capture_output=True,
                    text=True,
                    timeout=10,
                    env={
                        key: value for key, value in os.environ.items() if not key.startswith("PG")
                    },
                )
                if status.returncode == 0:
                    _run(
                        [
                            tools["pg_ctl"],
                            "--pgdata",
                            str(data_dir),
                            "--mode=immediate",
                            "--wait",
                            "stop",
                        ]
                    )

    if source_counts != restored_counts:
        raise RuntimeError("El conteo de filas restaurado no coincide con safe_test")

    return {
        "source_database": "safe_test",
        "backup_file": str(archive_path),
        "manifest_file": str(manifest_path),
        "private_files_archive": str(files_archive) if files_archive else None,
        "sha256": checksum,
        "table_count": len(source_counts),
        "total_rows": sum(source_counts.values()),
        "restore_verified": True,
        "counts_match": True,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--backup-dir",
        type=Path,
        default=Path.home() / "safe-backups",
        help="directorio privado fuera del checkout",
    )
    args = parser.parse_args()
    database_url = os.environ.get("SAFE_TEST_DATABASE_URL") or get_settings().test_database_url
    if not database_url:
        parser.error("SAFE_TEST_DATABASE_URL debe apuntar a la base local safe_test")
    report = run_backup_drill(database_url, args.backup_dir, get_settings().upload_storage_dir)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
