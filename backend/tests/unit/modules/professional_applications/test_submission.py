from io import BytesIO

import pytest
from starlette.datastructures import UploadFile

from app.api.v1.professional_applications import _build_payload
from app.core.errors import UnprocessableError
from app.modules.professional_applications.files import UploadKind
from app.modules.professional_applications.forms import ProfessionalApplicationForm
from app.modules.professional_applications.service import submit_professional_application


def valid_values() -> dict[str, str]:
    return {
        "nombres": "Ada",
        "apellidos": "Lovelace",
        "correo": "ada@example.com",
        "telefono": "+593999111222",
        "pais": "Ecuador",
        "ciudad": "Quito",
        "area_especializacion": "Contabilidad y tributacion",
        "descripcion_profesional": "Asesoria a empresas.",
        "modalidad_atencion": "AMBAS",
        "dias_disponibles": "[1,2,3]",
        "hora_inicio_referencial": "09:00",
        "hora_fin_referencial": "17:00",
        "acepta_validacion": "true",
        "acepta_terminos": "true",
    }


def test_invalid_application_fields_are_returned_with_actionable_spanish_messages() -> None:
    values = valid_values()
    values["correo"] = "correo-invalido"
    values["telefono"] = "abc"

    with pytest.raises(UnprocessableError) as caught:
        _build_payload(values)

    assert caught.value.field_errors["correo"] == ["Ingresa un correo electrónico válido."]
    assert caught.value.field_errors["telefono"] == [
        "Ingresa entre 7 y 30 caracteres usando números y signos +, (), punto o guion."
    ]


def test_model_validation_errors_point_to_consent_and_schedule_fields() -> None:
    without_consent = valid_values()
    without_consent["acepta_terminos"] = "false"
    with pytest.raises(UnprocessableError) as consent_error:
        _build_payload(without_consent)
    assert "acepta_validacion" in consent_error.value.field_errors
    assert "acepta_terminos" in consent_error.value.field_errors

    incomplete_schedule = valid_values()
    incomplete_schedule.pop("hora_fin_referencial")
    with pytest.raises(UnprocessableError) as schedule_error:
        _build_payload(incomplete_schedule)
    assert "hora_inicio_referencial" in schedule_error.value.field_errors
    assert "hora_fin_referencial" in schedule_error.value.field_errors


class _ExistingApplicationSession:
    def __init__(self):
        self.calls = []

    async def scalar(self, statement, params=None):
        self.calls.append((str(statement), params))
        return 1

    async def execute(self, statement, params=None):
        raise AssertionError("A duplicate retry must not take the email lock")


class _NoopStorage:
    async def put(self, *_args):
        raise AssertionError("A duplicate retry must not store the files again")

    async def delete(self, *_args):
        raise AssertionError("A duplicate retry has no orphaned files")


class _NoopScanner:
    def __init__(self):
        self.calls = 0

    async def scan(self, _content):
        self.calls += 1
        raise AssertionError("A duplicate retry must be detected before scanning again")


@pytest.mark.asyncio
@pytest.mark.parametrize("estado", ["PENDIENTE", "EN_REVISION", "APROBADA"])
async def test_retry_returns_the_generic_receipt_without_duplicates(estado: str) -> None:
    session = _ExistingApplicationSession()
    scanner = _NoopScanner()
    upload = UploadFile(filename="cv.pdf", file=BytesIO(b"%PDF-1.7\n%%EOF"))
    form = ProfessionalApplicationForm.model_validate(
        {
            **valid_values(),
            "dias_disponibles": [1, 2, 3],
        }
    )

    submission = await submit_professional_application(
        session,
        form=form,
        uploads=[(UploadKind.CV, upload)],
        storage=_NoopStorage(),
        scanner=scanner,
    )

    assert submission.response.model_dump() == {"estado": "RECIBIDA"}
    assert submission.storage_keys == ()
    assert scanner.calls == 0
    assert len(session.calls) == 1
    assert "postulacion_profesional" in session.calls[0][0]


class _OrderSession:
    def __init__(self, events):
        self.events = events

    async def scalar(self, _statement, _params=None):
        self.events.append("precheck")
        return None

    async def rollback(self):
        self.events.append("rollback")

    async def execute(self, statement, _params=None):
        self.events.append("lock" if "pg_advisory" in str(statement) else "query")
        raise _Stop


class _Stop(Exception):
    pass


class _RecordingScanner:
    def __init__(self, events):
        self.events = events

    async def scan(self, _content):
        self.events.append("scan")
        return False


@pytest.mark.asyncio
async def test_scanner_runs_with_no_transaction_open() -> None:
    events: list[str] = []
    upload = UploadFile(filename="cv.pdf", file=BytesIO(b"%PDF-1.7\n%%EOF"))
    form = ProfessionalApplicationForm.model_validate({**valid_values(), "dias_disponibles": [1]})

    with pytest.raises(_Stop):
        await submit_professional_application(
            _OrderSession(events),
            form=form,
            uploads=[(UploadKind.CV, upload)],
            storage=_NoopStorage(),
            scanner=_RecordingScanner(events),
        )

    assert events == ["precheck", "rollback", "scan", "lock"]
