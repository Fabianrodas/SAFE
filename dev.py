#!/usr/bin/env python3
"""Inicia API, worker y frontend de SAFE en terminales separadas e informa qué está listo."""

from __future__ import annotations

import base64
import json
import os
import shlex
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import NamedTuple


ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
HOST = "localhost"
BACKEND_PORT = "8000"
FRONTEND_PORT = "5173"
STOP_TIMEOUT_SECONDS = 5
READY_TIMEOUT_SECONDS = 60


class Service(NamedTuple):
    name: str
    process: subprocess.Popen[bytes]


class ServiceSpec(NamedTuple):
    name: str
    command: list[str]
    cwd: Path


def backend_interpreter() -> Path:
    """Usa el virtualenv del backend, que es donde se instalan sus dependencias."""
    if os.name == "nt":
        return BACKEND / ".venv" / "Scripts" / "python.exe"
    return BACKEND / ".venv" / "bin" / "python"


def preflight() -> tuple[Path, str]:
    required_paths = (
        BACKEND / "app" / "main.py",
        BACKEND / ".env",
        FRONTEND / "package.json",
        FRONTEND / "node_modules",
    )
    missing = [path for path in required_paths if not path.exists()]
    python = backend_interpreter()
    npm = shutil.which("npm")
    node = shutil.which("node")
    if not python.is_file():
        python_path = "Scripts/python.exe" if os.name == "nt" else "bin/python"
        missing.append(BACKEND / ".venv" / python_path)
    if npm is None or node is None:
        print(
            "No encontré Node.js y npm en PATH. Instala Node.js 24 y vuelve a ejecutar este script.",
            file=sys.stderr,
        )
        return python, ""

    if missing:
        print("Falta preparar el entorno local antes de iniciar SAFE:", file=sys.stderr)
        for path in missing:
            print(f"  - {path.relative_to(ROOT)}", file=sys.stderr)
        print(
            "Sigue la sección ‘Preparación inicial’ del README y vuelve a ejecutar el script.",
            file=sys.stderr,
        )
        return python, ""

    return python, npm


def popen_options() -> dict[str, object]:
    if os.name == "nt":
        return {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP}
    return {"start_new_session": True}


def service_commands(python: Path, npm: str) -> list[ServiceSpec]:
    backend_command = [
        str(python),
        "-m",
        "uvicorn",
        "app.main:app",
        "--host",
        HOST,
        "--port",
        BACKEND_PORT,
        "--reload",
    ]
    frontend_command = [
        npm,
        "run",
        "dev",
        "--",
        "--host",
        HOST,
        "--port",
        FRONTEND_PORT,
        "--strictPort",
    ]

    worker_command = [str(python), "-m", "app.modules.notifications.worker"]
    return [
        ServiceSpec("API", backend_command, BACKEND),
        ServiceSpec("Worker", worker_command, BACKEND),
        ServiceSpec("Frontend", frontend_command, FRONTEND),
    ]


def start_services(python: Path, npm: str) -> list[Service]:
    options = popen_options()
    services: list[Service] = []
    try:
        for spec in service_commands(python, npm):
            print(f"Iniciando {spec.name} …", flush=True)
            npm_on_windows = os.name == "nt" and spec.cwd == FRONTEND
            invocation: str | list[str] = (
                subprocess.list2cmdline(spec.command) if npm_on_windows else spec.command
            )
            services.append(
                Service(
                    spec.name,
                    subprocess.Popen(invocation, cwd=spec.cwd, shell=npm_on_windows, **options),
                )
            )
    except OSError as error:
        print(f"No se pudo iniciar un servicio: {error}", file=sys.stderr)
        stop_services(services)
        raise

    return services


def shell_quote(value: str | Path) -> str:
    return shlex.quote(str(value))


def keep_terminal_open(command: list[str], cwd: Path, name: str) -> str:
    shell = os.environ.get("SHELL") or "/bin/sh"
    command_line = shlex.join(command)
    return (
        f"cd {shell_quote(cwd)} || exit; "
        f"printf '\\n--- SAFE {name} ---\\n'; "
        f"{command_line}; status=$?; "
        f"printf '\\n{name} terminó con código %s. La terminal queda abierta.\\n' \"$status\"; "
        f"exec {shell_quote(shell)} -i"
    )


def powershell_literal(value: str | Path) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def start_windows_terminals(commands: list[ServiceSpec]) -> bool:
    powershell = shutil.which("pwsh") or shutil.which("powershell")
    if not powershell:
        return False

    for name, command, cwd in commands:
        invocation = " ".join(powershell_literal(part) for part in command)
        script = (
            f"$Host.UI.RawUI.WindowTitle = {powershell_literal('SAFE - ' + name)}; "
            f"Set-Location -LiteralPath {powershell_literal(cwd)}; "
            f"Write-Host 'Iniciando {name}; Ctrl+C detiene este servicio.'; "
            f"& {invocation}; "
            f"Write-Host ''; Write-Host '{name} terminó. La ventana queda abierta.'"
        )
        encoded = base64.b64encode(script.encode("utf-16le")).decode("ascii")
        subprocess.Popen(
            [powershell, "-NoLogo", "-NoExit", "-EncodedCommand", encoded],
            cwd=ROOT,
            creationflags=subprocess.CREATE_NEW_CONSOLE,
        )
    return True


def start_macos_terminals(commands: list[ServiceSpec]) -> bool:
    osascript = shutil.which("osascript")
    if not osascript:
        return False

    for name, command, cwd in commands:
        shell_command = keep_terminal_open(command, cwd, name)
        apple_script_command = (
            'tell application "Terminal" to do script "'
            + shell_command.replace("\\", "\\\\").replace('"', '\\"')
            + '"'
        )
        result = subprocess.run(
            [osascript, "-e", apple_script_command],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode != 0:
            detail = result.stderr.strip() or "No se pudo abrir Terminal."
            raise OSError(detail)
    return True


def linux_terminal_command(name: str, shell_command: str) -> list[str] | None:
    shell = os.environ.get("SHELL") or "/bin/sh"
    terminal = shutil.which(name)
    if not terminal:
        return None
    if name == "gnome-terminal":
        return [terminal, "--", shell, "-c", shell_command]
    if name == "konsole":
        return [terminal, "-e", shell, "-c", shell_command]
    if name == "xfce4-terminal":
        return [terminal, "--disable-server", "--execute", shell, "-c", shell_command]
    if name == "kitty":
        return [terminal, "--", shell, "-c", shell_command]
    if name == "alacritty":
        return [terminal, "-e", shell, "-c", shell_command]
    if name == "wezterm":
        return [terminal, "start", "--", shell, "-c", shell_command]
    return [terminal, "-e", shell, "-c", shell_command]


def start_linux_terminals(commands: list[ServiceSpec]) -> bool:
    if not os.environ.get("DISPLAY") and not os.environ.get("WAYLAND_DISPLAY"):
        return False

    terminal_names = (
        "gnome-terminal",
        "konsole",
        "xfce4-terminal",
        "kitty",
        "alacritty",
        "wezterm",
        "xterm",
    )
    terminal_name = next((name for name in terminal_names if shutil.which(name)), None)
    if terminal_name is None:
        return False

    for name, command, cwd in commands:
        shell_command = keep_terminal_open(command, cwd, name)
        invocation = linux_terminal_command(terminal_name, shell_command)
        if invocation is None:
            return False
        subprocess.Popen(invocation, cwd=ROOT, start_new_session=True)
    return True


def start_separate_terminals(python: Path, npm: str) -> bool:
    commands = service_commands(python, npm)
    if os.name == "nt":
        return start_windows_terminals(commands)
    if sys.platform == "darwin":
        return start_macos_terminals(commands)
    if sys.platform.startswith("linux"):
        return start_linux_terminals(commands)
    return False


def env_value(name: str) -> str | None:
    """Lee una variable de backend/.env sin mostrarla."""
    for line in (BACKEND / ".env").read_text(encoding="utf-8").splitlines():
        key, _, value = line.partition("=")
        if key.strip() == name:
            return value.strip() or None
    return None


def scanner_reachable() -> bool:
    host = env_value("SAFE_CLAMD_HOST")
    if not host:
        return False
    try:
        with socket.create_connection((host, int(env_value("SAFE_CLAMD_PORT") or 3310)), 2):
            return True
    except (OSError, ValueError):
        return False


def readiness_report() -> None:
    """Espera a la API e informa base, esquema y escáner, sin credenciales."""
    url = f"http://{HOST}:{BACKEND_PORT}/api/v1/health/ready"
    deadline = time.monotonic() + READY_TIMEOUT_SECONDS
    api = f"la API no respondió en {READY_TIMEOUT_SECONDS} s; revisa su terminal"
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2):
                api = "lista (base de datos y esquema al día)"
                break
        except urllib.error.HTTPError as error:
            try:
                code = json.loads(error.read())["error"]["code"]
            except (ValueError, KeyError, TypeError):
                code = str(error.code)
            hints = {
                "DATABASE_SCHEMA_OUTDATED": "esquema atrasado: ejecuta `alembic upgrade head` en backend/",
                "DATABASE_UNAVAILABLE": "no alcanza PostgreSQL: revisa que esté iniciado",
            }
            api = hints.get(code, f"no está lista ({code})")
            break
        except OSError:
            time.sleep(1)
    scanner = (
        "disponible"
        if scanner_reachable()
        else "no disponible: las postulaciones responderán 503 (ver README, «ClamAV local»)"
    )
    print(
        "\nEstado local de SAFE:\n"
        f"  API:      {api}\n"
        "  Worker:   iniciado (correos y trabajos de la outbox)\n"
        f"  Escáner:  {scanner}\n"
        f"  Frontend: http://{HOST}:{FRONTEND_PORT}\n",
        flush=True,
    )


def stop_service(service: Service) -> None:
    process = service.process
    if process.poll() is not None:
        return

    try:
        if os.name == "nt":
            process.send_signal(signal.CTRL_BREAK_EVENT)
        else:
            os.killpg(process.pid, signal.SIGTERM)
    except (OSError, ProcessLookupError):
        pass


def stop_services(services: list[Service]) -> None:
    active = [service for service in services if service.process.poll() is None]
    for service in active:
        stop_service(service)

    deadline = time.monotonic() + STOP_TIMEOUT_SECONDS
    while time.monotonic() < deadline and any(
        service.process.poll() is None for service in active
    ):
        time.sleep(0.1)

    for service in active:
        process = service.process
        if process.poll() is not None:
            continue
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/PID", str(process.pid), "/T", "/F"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        else:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except (OSError, ProcessLookupError):
                pass
        try:
            process.wait(timeout=STOP_TIMEOUT_SECONDS)
        except subprocess.TimeoutExpired:
            process.kill()


def main() -> int:
    python, npm = preflight()
    if not npm:
        return 1

    fallback_reason = "No hay una terminal separada compatible disponible."
    try:
        if start_separate_terminals(python, npm):
            print(
                "SAFE se está iniciando en terminales separadas. "
                "Los logs de API, worker y frontend aparecen en sus ventanas; "
                "usa Ctrl+C en cada una para detener ese servicio.",
                flush=True,
            )
            readiness_report()
            return 0
    except OSError as error:
        fallback_reason = f"No se pudieron abrir terminales separadas ({error})."

    print(
        f"{fallback_reason} Iniciaré los servicios en esta terminal.",
        flush=True,
    )
    services: list[Service] = []
    try:
        services = start_services(python, npm)
        print("SAFE está iniciando. Usa Ctrl+C para detener todos los servicios.", flush=True)
        readiness_report()
        while True:
            for service in services:
                exit_code = service.process.poll()
                if exit_code is not None:
                    print(
                        f"{service.name} terminó con código {exit_code}; "
                        "deteniendo los demás servicios."
                    )
                    return exit_code or 1
            time.sleep(0.25)
    except KeyboardInterrupt:
        print("\nDeteniendo los servicios…", flush=True)
        return 0
    except OSError:
        return 1
    finally:
        stop_services(services)
        if services:
            print("Servicios detenidos.", flush=True)


if __name__ == "__main__":
    raise SystemExit(main())
