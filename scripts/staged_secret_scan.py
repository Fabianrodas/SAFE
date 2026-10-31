#!/usr/bin/env python3
"""Scan the exact Git index snapshot for secret candidates."""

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


def scan(root: Path, backend: Path) -> None:
    paths = staged_paths(root)
    if not paths:
        print("No staged files to scan.")
        return

    with tempfile.TemporaryDirectory(prefix="safe-staged-secrets-") as directory:
        snapshot = Path(directory)
        scan_paths: list[str] = []
        for relative in paths:
            staged_content = read_staged_blob(root, relative)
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
    scan(repository, repository / "backend")
