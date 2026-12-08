#!/usr/bin/env python3
"""Busca secretos en lo staged (local) o en un rango de commits (CI).

Uso: staged_secret_scan.py <repo> [--range BASE..HEAD]

Alcance con --range: revisa el contenido de cada archivo tocado tal como queda en
HEAD, no cada commit intermedio. Un secreto agregado y borrado dentro del mismo
rango no se detecta; el hook local (modo staged) es la defensa para ese caso.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path


LOCKFILES = {"frontend/package-lock.json", "backend/uv.lock"}


def staged_paths(root: Path) -> list[str]:
    raw_paths = subprocess.check_output(
        ["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"],
        cwd=root,
    )
    return [path for path in raw_paths.decode().split("\0") if path]


def range_paths(root: Path, commit_range: str) -> list[str]:
    raw_paths = subprocess.check_output(
        ["git", "diff", "--name-only", "--diff-filter=ACMR", "-z", commit_range],
        cwd=root,
    )
    return [path for path in raw_paths.decode().split("\0") if path]


def read_blob_at(root: Path, revision: str, path: str) -> bytes:
    return subprocess.check_output(["git", "show", f"{revision}:{path}"], cwd=root)


def read_staged_blob(root: Path, path: str) -> bytes:
    return subprocess.check_output(["git", "show", f":{path}"], cwd=root)


def _remove_json_integrity(value: object) -> None:
    if isinstance(value, dict):
        value.pop("integrity", None)
        for child in value.values():
            _remove_json_integrity(child)
    elif isinstance(value, list):
        for child in value:
            _remove_json_integrity(child)


def normalize_for_scan(path: str, content: bytes) -> bytes:
    if path == "frontend/package-lock.json":
        lock = json.loads(content)
        _remove_json_integrity(lock)
        return (json.dumps(lock, indent=2, ensure_ascii=False) + "\n").encode()
    if path == "backend/uv.lock":
        # These hashes verify downloaded artifacts; they are not credentials.
        return re.sub(rb'(?<=\bhash = ")[^"]+(?=")', b"", content)
    return content


def scan(root: Path, backend: Path, commit_range: str | None = None) -> None:
    if commit_range:
        head = commit_range.split("..", 1)[1] or "HEAD"
        paths = range_paths(root, commit_range)

        def read(relative: str) -> bytes:
            return read_blob_at(root, head, relative)
    else:
        paths = staged_paths(root)

        def read(relative: str) -> bytes:
            return read_staged_blob(root, relative)

    if not paths:
        print("No files to scan.")
        return

    with tempfile.TemporaryDirectory(prefix="safe-staged-secrets-") as directory:
        snapshot = Path(directory)
        scan_paths: list[str] = []
        for relative in paths:
            staged_content = read(relative)
            normalized = normalize_for_scan(relative, staged_content)
            target = snapshot / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(normalized)
            scan_paths.append(str(target))

        subprocess.run(
            [
                "uv", "run", "--project", str(backend), "--locked", "--extra", "security",
                "detect-secrets-hook", *scan_paths,
            ],
            cwd=root,
            check=True,
        )


if __name__ == "__main__":
    repository = Path(sys.argv[1]).resolve()
    selected_range = None
    if len(sys.argv) == 4 and sys.argv[2] == "--range" and ".." in sys.argv[3]:
        selected_range = sys.argv[3]
    elif len(sys.argv) != 2:
        raise SystemExit("Uso: staged_secret_scan.py <repo> [--range BASE..HEAD]")
    scan(repository, repository / "backend", selected_range)
