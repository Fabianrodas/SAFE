#!/usr/bin/env python3
"""Inicia el frontend y el backend local de SAFE en terminales separadas."""

from __future__ import annotations

import base64
import os
import shlex
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path
from typing import NamedTuple


ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
HOST = "localhost"
BACKEND_PORT = "8000"
FRONTEND_PORT = "5173"
STOP_TIMEOUT_SECONDS = 5


class Service(NamedTuple):
    name: str
    process: subprocess.Popen[bytes]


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


def service_commands(python: Path, npm: str) -> tuple[list[str], list[str]]:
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

    return backend_command, frontend_command


def start_services(python: Path, npm: str) -> list[Service]:
    options = popen_options()
    services: list[Service] = []
    backend_command, frontend_command = service_commands(python, npm)

    try:
        print(f"Iniciando API en http://{HOST}:{BACKEND_PORT} …", flush=True)
        services.append(
            Service("API", subprocess.Popen(backend_command, cwd=BACKEND, **options))
        )
        print(f"Iniciando frontend en http://{HOST}:{FRONTEND_PORT} …", flush=True)
        frontend_invocation: str | list[str] = (
            subprocess.list2cmdline(frontend_command)
            if os.name == "nt"
            else frontend_command
        )
        services.append(
            Service(
                "Frontend",
                subprocess.Popen(
                    frontend_invocation,
                    cwd=FRONTEND,
                    shell=os.name == "nt",
                    **options,
                ),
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


def start_windows_terminals(commands: tuple[list[str], list[str]]) -> bool:
    powershell = shutil.which("pwsh") or shutil.which("powershell")
    if not powershell:
        return False

    for name, command, cwd in (
        ("API", commands[0], BACKEND),
        ("Frontend", commands[1], FRONTEND),
    ):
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


def start_macos_terminals(commands: tuple[list[str], list[str]]) -> bool:
    osascript = shutil.which("osascript")
    if not osascript:
        return False

    for name, command, cwd in (
        ("API", commands[0], BACKEND),
        ("Frontend", commands[1], FRONTEND),
    ):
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


def start_linux_terminals(commands: tuple[list[str], list[str]]) -> bool:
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

    for name, command, cwd in (
        ("API", commands[0], BACKEND),
        ("Frontend", commands[1], FRONTEND),
    ):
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
                "Los logs de API y frontend aparecen en sus ventanas; "
                "usa Ctrl+C en cada una para detener ese servicio.",
                flush=True,
            )
            return 0
    except OSError as error:
        fallback_reason = f"No se pudieron abrir terminales separadas ({error})."

    print(
        f"{fallback_reason} Iniciaré ambos servicios en esta terminal.",
        flush=True,
    )
    services: list[Service] = []
    try:
        services = start_services(python, npm)
        print("SAFE está iniciando. Usa Ctrl+C para detener ambos servicios.", flush=True)
        while True:
            for service in services:
                exit_code = service.process.poll()
                if exit_code is not None:
                    print(
                        f"{service.name} terminó con código {exit_code}; "
                        "deteniendo el otro servicio."
                    )
                    return exit_code or 1
            time.sleep(0.25)
    except KeyboardInterrupt:
        print("\nDeteniendo frontend y API…", flush=True)
        return 0
    except OSError:
        return 1
    finally:
        stop_services(services)
        if services:
            print("Servicios detenidos.", flush=True)


if __name__ == "__main__":
    raise SystemExit(main())
