"""Ningún texto del código debe quedar con doble codificación UTF-8."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
MOJIBAKE = re.compile("[\u00c3\u00c2][\u0080-\u00bf]")
SOURCES = [
    path
    for folder in (ROOT / "backend" / "app", ROOT / "backend" / "tests", ROOT / "frontend" / "src")
    for path in folder.rglob("*")
    if path.suffix in {".py", ".ts", ".tsx", ".json"} and "generated" not in path.parts
]


def test_sources_have_no_double_encoded_text() -> None:
    corrupted = [
        f"{path.relative_to(ROOT).as_posix()}:{number}"
        for path in SOURCES
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
        if MOJIBAKE.search(line)
    ]
    assert corrupted == []
