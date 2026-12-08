"""Baseline del backend en un solo comando.

    python check.py            # todas las puertas
    python check.py --fast     # sin las que tocan PostgreSQL

Ejecuta todas las puertas aunque una falle, para no tener que descubrirlas de
una en una, e informa el resultado real de cada una. Sale con código distinto
de cero si alguna falló.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent
PYTHON = sys.executable

Gate = tuple[str, list[str], bool]

GATES: list[Gate] = [
    ("ruff check", [PYTHON, "-m", "ruff", "check", "."], False),
    ("ruff format", [PYTHON, "-m", "ruff", "format", "--check", "."], False),
    ("mypy", [PYTHON, "-m", "mypy", "app", "alembic", "check.py"], False),
    ("compileall", [PYTHON, "-m", "compileall", "-q", "app", "tests", "alembic"], False),
    ("pytest", [PYTHON, "-m", "pytest"], True),
]


def test_database_configured() -> bool:
    """Sin base desechable pytest omite las pruebas de PostgreSQL y daría un falso verde."""
    from app.core.config import Settings

    if Settings().test_database_url is None:
        print("SAFE_TEST_DATABASE_URL no está configurada: las pruebas de base se omitirían.")
        return False
    return True


def alembic_at_head() -> bool:
    completed = subprocess.run(  # noqa: S603
        [PYTHON, "-m", "alembic", "current"],
        cwd=BACKEND_ROOT,
        check=False,
        capture_output=True,
        text=True,
    )
    print(completed.stdout.strip() or completed.stderr.strip())
    return completed.returncode == 0 and "(head)" in completed.stdout


CHECKS = [
    ("base de pruebas configurada", test_database_configured),
    ("alembic en la cabeza", alembic_at_head),
]


def run(name: str, command: list[str]) -> bool:
    print(f"\n=== {name} " + "=" * max(0, 60 - len(name)))
    completed = subprocess.run(command, cwd=BACKEND_ROOT, check=False)  # noqa: S603
    return completed.returncode == 0


def main(argv: list[str]) -> int:
    fast = "--fast" in argv
    results: dict[str, bool] = {}

    for name, command, needs_database in GATES:
        if fast and needs_database:
            print(f"\n=== {name}: OMITIDA por --fast")
            continue
        results[name] = run(name, command)
    if fast:
        print("\n=== comprobaciones de PostgreSQL: OMITIDAS por --fast")
    else:
        for name, check in CHECKS:
            print(f"\n=== {name} " + "=" * max(0, 60 - len(name)))
            results[name] = check()

    print("\n" + "=" * 68)
    for name, passed in results.items():
        print(f"{'PASS' if passed else 'FAIL'}  {name}")

    failed = [name for name, passed in results.items() if not passed]
    if failed:
        print(f"\n{len(failed)} puerta(s) en rojo: {', '.join(failed)}")
        return 1
    print(f"\n{len(results)} puertas en verde.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
