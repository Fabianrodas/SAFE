"""Export the local FastAPI contract without starting application services."""

import argparse
import importlib
import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))


def build_openapi_schema() -> dict[str, object]:
    """Build the API schema with isolated settings and without entering lifespan."""
    from app.core import config

    settings = config.Settings(_env_file=None, environment="test", database_url=None)
    original_get_settings = config.get_settings
    config.get_settings = lambda: settings
    try:
        app_main = importlib.import_module("app.main")
    finally:
        config.get_settings = original_get_settings
    app_main.get_settings = original_get_settings

    app = app_main.create_app(settings)
    return app.openapi()


def serialize_openapi_schema(schema: dict[str, object]) -> bytes:
    """Serialize a schema deterministically as UTF-8 JSON with a final newline."""
    serialized = json.dumps(schema, ensure_ascii=False, indent=2, sort_keys=True)
    return f"{serialized}\n".encode()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path, help="Ruta del JSON resultante")
    arguments = parser.parse_args()
    arguments.output.write_bytes(serialize_openapi_schema(build_openapi_schema()))


if __name__ == "__main__":
    main()
