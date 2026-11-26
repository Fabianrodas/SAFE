import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

MFA_KEY = "k" * 40
RUTA = "/api/v1/dev/correos/verificacion"


def _app(tmp_path: Path, environment: str = "local"):
    settings = Settings(
        _env_file=None,
        environment=environment,
        email_sink_dir=tmp_path,
        mfa_encryption_key=MFA_KEY,
    )
    return create_app(settings)


def test_devuelve_el_ultimo_enlace_de_verificacion_del_buzon_local(tmp_path: Path) -> None:
    (tmp_path / "a.json").write_text(
        json.dumps(
            {
                "to": "nueva@safe.ec",
                "verification_url": "http://127.0.0.1:5173/signup?token=abc",
            }
        ),
        encoding="utf-8",
    )
    (tmp_path / "b.json").write_text(
        json.dumps({"to": "otra@safe.ec", "title": "Aviso"}), encoding="utf-8"
    )
    client = TestClient(_app(tmp_path))

    respuesta = client.get(RUTA, params={"correo": "Nueva@safe.ec"})
    assert respuesta.status_code == 200
    assert respuesta.json() == {"ruta": "/signup?token=abc"}
    assert client.get(RUTA, params={"correo": "otra@safe.ec"}).status_code == 404


def test_la_ruta_no_existe_fuera_de_local(tmp_path: Path) -> None:
    client = TestClient(_app(tmp_path, environment="test"))
    assert client.get(RUTA, params={"correo": "nueva@safe.ec"}).status_code == 404
    assert "/api/v1/dev/correos/verificacion" not in client.app.openapi()["paths"]
