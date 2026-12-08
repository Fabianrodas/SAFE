"""Public professional applications accept only scanned, private uploads."""

import io
import json
from pathlib import Path
from typing import Any

import httpx
import pytest
from PIL import Image
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client

_ENDPOINT = "/api/v1/professional-applications"
_PDF = b"%PDF-1.7\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n"
_MAX_REQUEST_BYTES = 28 * 1024 * 1024


def _image_bytes(image_format: str) -> bytes:
    output = io.BytesIO()
    Image.new("RGB", (4, 3), color=(20, 80, 120)).save(output, format=image_format)
    return output.getvalue()


def _form(email: str = "applicant@example.com") -> dict[str, str]:
    return {
        "nombres": "Ada",
        "apellidos": "Lovelace",
        "correo": email,
        "telefono": "+593999111222",
        "pais": "Ecuador",
        "ciudad": "Quito",
        "area_especializacion": "Contabilidad y tributacion",
        "especialidad_principal": "Tributacion",
        "trabajo_actual": "Consultora independiente",
        "numero_licencia": "MAT-1234",
        "entidad_emisora": "Colegio profesional",
        "como_llego_safe": "Referido",
        "descripcion_profesional": "Asesoria a empresas pequenas.",
        "modalidad_atencion": "AMBAS",
        "tarifa_referencial": "45.00",
        "dias_disponibles": json.dumps([1, 2, 3, 4, 5]),
        "hora_inicio_referencial": "09:00",
        "hora_fin_referencial": "17:00",
        "acepta_validacion": "true",
        "acepta_terminos": "true",
    }


def _files(*, cv: tuple[str, bytes, str] | None = None):
    return {
        "cv": cv or ("cv.pdf", _PDF, "application/pdf"),
        "credencial": ("credencial.pdf", _PDF, "application/pdf"),
        "foto": ("perfil.png", _image_bytes("PNG"), "image/png"),
    }


class MemoryPrivateStorage:
    def __init__(self, *, fail_after_put: int | None = None) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}
        self.fail_after_put = fail_after_put
        self.put_calls = 0

    async def put(self, key: str, content: bytes, content_type: str, _sha256: str) -> None:
        self.put_calls += 1
        self.objects[key] = (content, content_type)
        if self.put_calls == self.fail_after_put:
            raise OSError("upload acknowledgement lost after object write")

    async def delete(self, key: str) -> None:
        self.objects.pop(key, None)


class FakeScanner:
    def __init__(self, *, infected: bool = False, unavailable: bool = False) -> None:
        self.infected = infected
        self.unavailable = unavailable
        self.calls = 0
        self.scanned_contents: list[bytes] = []

    async def scan(self, content: bytes) -> bool:
        self.calls += 1
        self.scanned_contents.append(content)
        if self.unavailable:
            raise OSError("scanner unavailable")
        return self.infected


class OversizedBodyStream(httpx.AsyncByteStream):
    async def __aiter__(self):
        prefix = (
            b'--untrusted\r\nContent-Disposition: form-data; name="cv"; '
            b'filename="oversized.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.7\n'
        )
        suffix = b"\r\n--untrusted--\r\n"
        remaining = _MAX_REQUEST_BYTES + 1 - len(prefix) - len(suffix)
        chunk = b"x" * (256 * 1024)
        yield prefix
        while remaining:
            current = chunk[:remaining]
            remaining -= len(current)
            yield current
        yield suffix


@pytest.mark.asyncio
async def test_application_persists_form_and_three_scanned_private_assets(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    storage = MemoryPrivateStorage()
    scanner = FakeScanner()
    polyglot_marker = b"<html><script>window.polyglot = true</script></html>"
    files = _files()
    files["foto"] = ("perfil.png", _image_bytes("PNG") + polyglot_marker, "image/png")
    app_settings = Settings(
        _env_file=None,
        environment="test",
        cookie_secure_override=False,
        database_url=migrated_database,
        email_sink_dir=tmp_path / "email-sink",
    )

    def configure(app: Any) -> None:
        app.state.professional_application_storage = storage
        app.state.professional_application_scanner = scanner

    async with api_client(app_settings, configure=configure) as client:
        csrf = await client.get("/api/v1/security/csrf-token")
        response = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf.json()["csrf_token"]},
            data=_form(),
            files=files,
        )

    assert response.status_code == 201, response.text
    assert response.json() == {"estado": "RECIBIDA"}
    application_id = await db_session.scalar(
        text(
            "SELECT postulacion_id FROM public.postulacion_profesional "
            "WHERE correo='applicant@example.com'"
        )
    )
    assert "cv.pdf" not in response.text
    row = (
        (
            await db_session.execute(
                text(
                    "SELECT nombres,correo,estado,cv_url,archivo_credencial_url "
                    "FROM public.postulacion_profesional WHERE postulacion_id=:id"
                ),
                {"id": application_id},
            )
        )
        .mappings()
        .one()
    )
    assert row["nombres"] == "Ada"
    assert row["correo"] == "applicant@example.com"
    assert row["estado"] == "PENDIENTE"
    assert row["cv_url"] is None
    assert row["archivo_credencial_url"] is None
    assets = (
        (
            await db_session.execute(
                text(
                    "SELECT tipo,content_type,size_bytes,scan_status,storage_key "
                    "FROM public.postulacion_archivo WHERE postulacion_id=:id ORDER BY tipo"
                ),
                {"id": application_id},
            )
        )
        .mappings()
        .all()
    )
    assert [asset["tipo"] for asset in assets] == ["CREDENCIAL", "CV", "FOTO"]
    assert all(asset["scan_status"] == "LIMPIO" for asset in assets)
    assert len(storage.objects) == 3
    assert scanner.calls == 3
    assert all(".." not in asset["storage_key"] for asset in assets)
    assert all(polyglot_marker not in content for content in scanner.scanned_contents)
    photo_key = next(asset["storage_key"] for asset in assets if asset["tipo"] == "FOTO")
    assert polyglot_marker not in storage.objects[photo_key][0]

    # Una postulación repetida recibe el mismo recibo: no revela que ya existía.
    async with api_client(app_settings, configure=configure) as client:
        csrf = await client.get("/api/v1/security/csrf-token")
        repeated = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf.json()["csrf_token"]},
            data=_form(),
            files=_files(),
        )
    assert repeated.status_code == 201, repeated.text
    assert repeated.json() == response.json()
    assert (
        await db_session.scalar(
            text(
                "SELECT count(*) FROM public.postulacion_profesional "
                "WHERE correo='applicant@example.com'"
            )
        )
        == 1
    )

    # The API commits through its own session. Remove the test row so the
    # migration downgrade safety test can verify its empty-database path.
    await db_session.execute(
        text("DELETE FROM public.postulacion_profesional WHERE postulacion_id=:id"),
        {"id": application_id},
    )
    await db_session.commit()


@pytest.mark.asyncio
async def test_application_rejects_fake_mime_path_filename_and_extra_fields(
    migrated_database: str, tmp_path: Path
) -> None:
    app_settings = Settings(
        _env_file=None,
        environment="test",
        cookie_secure_override=False,
        database_url=migrated_database,
    )
    storage = MemoryPrivateStorage()
    scanner = FakeScanner()

    def configure(app: Any) -> None:
        app.state.professional_application_storage = storage
        app.state.professional_application_scanner = scanner

    async with api_client(app_settings, configure=configure) as client:
        csrf = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]
        fake_mime = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf},
            data=_form("fake-mime@example.com"),
            files=_files(cv=("cv.pdf", b"plain text is not PDF", "application/pdf")),
        )
        path_filename = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf},
            data=_form("path-name@example.com"),
            files=_files(cv=("..\\private\\cv.pdf", _PDF, "application/pdf")),
        )
        extra = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf},
            data={**_form("extra@example.com"), "estado": "APROBADA"},
            files=_files(),
        )
        unsupported = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf},
            data=_form("unsupported@example.com"),
            files={**_files(), "credencial": ("script.exe", b"MZ", "application/octet-stream")},
        )

    assert fake_mime.status_code == 422
    assert path_filename.status_code == 422
    assert extra.status_code == 422
    assert unsupported.status_code == 422
    assert storage.objects == {}


@pytest.mark.asyncio
async def test_application_enforces_size_csrf_consent_and_scanner_fail_closed(
    migrated_database: str, tmp_path: Path
) -> None:
    storage = MemoryPrivateStorage()
    app_settings = Settings(
        _env_file=None,
        environment="test",
        cookie_secure_override=False,
        database_url=migrated_database,
    )
    scanner = FakeScanner()

    def configure(app: Any) -> None:
        app.state.professional_application_storage = storage
        app.state.professional_application_scanner = scanner

    async with api_client(app_settings, configure=configure) as client:
        csrf = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]
        missing_csrf = await client.post(_ENDPOINT, data=_form(), files=_files())
        no_consent = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf},
            data={**_form("no-consent@example.com"), "acepta_terminos": "false"},
            files=_files(),
        )
        oversized = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf},
            data=_form("large@example.com"),
            files=_files(cv=("large.pdf", _PDF + b"x" * (10 * 1024 * 1024), "application/pdf")),
        )

    assert missing_csrf.status_code == 403
    assert no_consent.status_code == 422
    assert oversized.status_code == 413
    assert scanner.calls == 0
    assert storage.objects == {}


@pytest.mark.asyncio
async def test_application_rejects_infected_or_unavailable_scanner_without_partial_data(
    migrated_database: str, db_session: AsyncSession, tmp_path: Path
) -> None:
    storage = MemoryPrivateStorage()
    app_settings = Settings(
        _env_file=None,
        environment="test",
        cookie_secure_override=False,
        database_url=migrated_database,
    )

    def infected_configure(app: Any) -> None:
        app.state.professional_application_storage = storage
        app.state.professional_application_scanner = FakeScanner(infected=True)

    async with api_client(app_settings, configure=infected_configure) as client:
        csrf = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]
        infected = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf},
            data=_form("infected@example.com"),
            files=_files(),
        )

    assert infected.status_code == 422
    assert storage.objects == {}
    count = await db_session.scalar(
        text("SELECT count(*) FROM public.postulacion_profesional WHERE correo=:email"),
        {"email": "infected@example.com"},
    )
    assert count == 0

    def unavailable_configure(app: Any) -> None:
        app.state.professional_application_storage = storage
        app.state.professional_application_scanner = FakeScanner(unavailable=True)

    async with api_client(app_settings, configure=unavailable_configure) as client:
        csrf = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]
        unavailable = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf},
            data=_form("scan-error@example.com"),
            files=_files(),
        )

    assert unavailable.status_code == 503
    assert storage.objects == {}


@pytest.mark.asyncio
async def test_application_storage_failure_cleans_objects_and_rolls_back_database(
    migrated_database: str, db_session: AsyncSession
) -> None:
    storage = MemoryPrivateStorage(fail_after_put=2)
    scanner = FakeScanner()
    app_settings = Settings(
        _env_file=None,
        environment="test",
        cookie_secure_override=False,
        database_url=migrated_database,
    )

    def configure(app: Any) -> None:
        app.state.professional_application_storage = storage
        app.state.professional_application_scanner = scanner

    async with api_client(app_settings, configure=configure) as client:
        csrf = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]
        response = await client.post(
            _ENDPOINT,
            headers={"X-CSRF-Token": csrf},
            data=_form("storage-failure@example.com"),
            files=_files(),
        )

    assert response.status_code == 503
    assert scanner.calls == 3
    assert storage.objects == {}
    count = await db_session.scalar(
        text("SELECT count(*) FROM public.postulacion_profesional WHERE correo=:email"),
        {"email": "storage-failure@example.com"},
    )
    assert count == 0


@pytest.mark.asyncio
async def test_application_rejects_chunked_body_over_request_limit(
    migrated_database: str,
) -> None:
    app_settings = Settings(
        _env_file=None,
        environment="test",
        cookie_secure_override=False,
        database_url=migrated_database,
    )

    async with api_client(app_settings) as client:
        csrf = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]
        response = await client.post(
            _ENDPOINT,
            headers={
                "X-CSRF-Token": csrf,
                "Content-Type": "multipart/form-data; boundary=untrusted",
            },
            content=OversizedBodyStream(),
        )

    assert response.status_code == 413


@pytest.mark.asyncio
async def test_application_returns_controlled_error_for_malformed_multipart(
    migrated_database: str,
) -> None:
    app_settings = Settings(
        _env_file=None,
        environment="test",
        cookie_secure_override=False,
        database_url=migrated_database,
    )

    async with api_client(app_settings) as client:
        csrf = (await client.get("/api/v1/security/csrf-token")).json()["csrf_token"]
        response = await client.post(
            _ENDPOINT,
            headers={
                "X-CSRF-Token": csrf,
                "Content-Type": "multipart/form-data; boundary=broken",
            },
            content=b"not a multipart form",
        )

    assert response.status_code == 400
    assert response.json()["error"]["code"] == "PROFESSIONAL_APPLICATION_MULTIPART_INVALID"
