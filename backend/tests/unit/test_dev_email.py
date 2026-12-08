import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

MFA_KEY = "k" * 40
RUTA = "/api/v1/dev/correos/verificacion"


def _app(tmp_path: Path, environment: str = "local", *, mailbox: bool = True):
    settings = Settings(
        _env_file=None,
        environment=environment,
        dev_mailbox_enabled=mailbox and environment == "local",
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
    client = TestClient(_app(tmp_path), client=("127.0.0.1", 12345))

    respuesta = client.get(RUTA, params={"correo": "Nueva@safe.ec"})
    assert respuesta.status_code == 200
    assert respuesta.json() == {"ruta": "/signup?token=abc"}
    assert client.get(RUTA, params={"correo": "otra@safe.ec"}).status_code == 404


def test_la_ruta_no_existe_fuera_de_local(tmp_path: Path) -> None:
    client = TestClient(_app(tmp_path, environment="test"))
    assert client.get(RUTA, params={"correo": "nueva@safe.ec"}).status_code == 404
    assert "/api/v1/dev/correos/verificacion" not in client.app.openapi()["paths"]


def test_devuelve_enlaces_locales_de_activacion_y_recuperacion(tmp_path: Path) -> None:
    (tmp_path / "activation.json").write_text(
        json.dumps(
            {
                "to": "colaborador@safe.ec",
                "activation_url": "http://localhost:5173/activate-account#token=activation-token",
            }
        ),
        encoding="utf-8",
    )
    (tmp_path / "reset.json").write_text(
        json.dumps(
            {
                "to": "colaborador@safe.ec",
                "password_reset_url": "http://localhost:5173/reset-password?token=reset-token",
            }
        ),
        encoding="utf-8",
    )
    client = TestClient(_app(tmp_path), client=("127.0.0.1", 12345))

    activation = client.get(
        "/api/v1/dev/correos/activacion-colaborador",
        params={"correo": "COLABORADOR@safe.ec"},
    )
    reset = client.get(
        "/api/v1/dev/correos/restablecimiento",
        params={"correo": "colaborador@safe.ec"},
    )

    assert activation.status_code == 200
    assert activation.json() == {"ruta": "/activate-account#token=activation-token"}
    assert reset.status_code == 200
    assert reset.json() == {"ruta": "/reset-password?token=reset-token"}


def test_buzon_local_no_expone_enlaces_a_clientes_remotos(tmp_path: Path) -> None:
    (tmp_path / "a.json").write_text(
        json.dumps(
            {
                "to": "persona@safe.ec",
                "verification_url": "http://localhost:5173/signup?token=secret",
            }
        ),
        encoding="utf-8",
    )
    client = TestClient(_app(tmp_path), client=("192.0.2.10", 12345))

    respuesta = client.get(RUTA, params={"correo": "persona@safe.ec"})

    assert respuesta.status_code == 403


def test_consulta_aviso_de_postulacion_solo_en_el_buzon_local(tmp_path: Path) -> None:
    (tmp_path / "decision.json").write_text(
        json.dumps(
            {
                "to": "postulante@safe.ec",
                "subject": "Resultado de tu postulación a SAFE",
                "notification": "La revisión fue realizada. Motivo: falta validar la credencial.",
            }
        ),
        encoding="utf-8",
    )
    client = TestClient(_app(tmp_path), client=("127.0.0.1", 12345))

    respuesta = client.get(
        "/api/v1/dev/correos/aviso-postulacion",
        params={"correo": "postulante@safe.ec"},
    )

    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "asunto": "Resultado de tu postulación a SAFE",
        "mensaje": "La revisión fue realizada. Motivo: falta validar la credencial.",
    }


def test_no_devuelve_rutas_de_correo_que_intentan_salir_del_mismo_origen(tmp_path: Path) -> None:
    (tmp_path / "a.json").write_text(
        json.dumps(
            {
                "to": "persona@safe.ec",
                "verification_url": "https://safe.ec//sitio-externo.example/ruta?token=privado",
            }
        ),
        encoding="utf-8",
    )
    client = TestClient(_app(tmp_path), client=("127.0.0.1", 12345))

    respuesta = client.get(RUTA, params={"correo": "persona@safe.ec"})

    assert respuesta.status_code == 404


def test_mailbox_routes_need_the_explicit_flag(tmp_path: Path) -> None:
    client = TestClient(_app(tmp_path, mailbox=False))

    assert client.get("/api/v1/dev/correos/verificacion").status_code == 404


def test_mailbox_flag_is_rejected_outside_local() -> None:
    with pytest.raises(ValueError, match="SAFE_DEV_MAILBOX_ENABLED"):
        Settings(_env_file=None, environment="test", dev_mailbox_enabled=True)
