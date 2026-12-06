"""Public professional application submission API."""

import json
from collections.abc import Mapping
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, status
from fastapi.exceptions import RequestValidationError
from pydantic import ValidationError
from python_multipart.exceptions import MultipartParseError
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.csrf import require_csrf_token
from app.core.errors import (
    BadRequestError,
    FieldErrors,
    PayloadTooLargeError,
    UnprocessableError,
    field_errors_from_validation,
)
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.professional_applications.files import PrivateObjectStorage, UploadKind
from app.modules.professional_applications.forms import (
    ProfessionalApplicationForm,
    ProfessionalApplicationResponse,
)
from app.modules.professional_applications.service import (
    MAX_REQUEST_BYTES,
    ApplicationSubmission,
    MalwareScanner,
    cleanup_objects,
    submit_professional_application,
)

router = APIRouter(prefix="/professional-applications", tags=["professional-applications"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]

_FORM_FIELDS = {
    "nombres",
    "apellidos",
    "correo",
    "telefono",
    "pais",
    "ciudad",
    "area_especializacion",
    "especialidad_principal",
    "trabajo_actual",
    "numero_licencia",
    "entidad_emisora",
    "como_llego_safe",
    "descripcion_profesional",
    "modalidad_atencion",
    "tarifa_referencial",
    "dias_disponibles",
    "hora_inicio_referencial",
    "hora_fin_referencial",
    "acepta_validacion",
    "acepta_terminos",
}
_FILE_FIELDS = {"cv": UploadKind.CV, "credencial": UploadKind.CREDENTIAL, "foto": UploadKind.PHOTO}


def _invalid_form(field_errors: FieldErrors | None = None) -> UnprocessableError:
    return UnprocessableError(
        "PROFESSIONAL_APPLICATION_FORM_INVALID",
        "Revisa la información de la postulación y corrige los campos marcados.",
        field_errors=field_errors,
    )


def _application_field_errors(exc: ValidationError) -> FieldErrors:
    errors = field_errors_from_validation(RequestValidationError(exc.errors()))
    model_errors = errors.pop("_", [])
    for error in exc.errors():
        parts = [str(part) for part in error.get("loc", ())]
        field = next((part for part in parts if part not in ("body", "query", "path")), "_")
        if field == "correo":
            errors[field] = ["Ingresa un correo electrónico válido."]
        elif field == "telefono":
            errors[field] = [
                "Ingresa entre 7 y 30 caracteres usando números y signos +, (), punto o guion."
            ]

    for message in model_errors:
        if "aceptar la validación y los términos" in message:
            errors["acepta_validacion"] = ["Confirma que autorizas la validación de tu perfil."]
            errors["acepta_terminos"] = ["Acepta la política y el tratamiento de tus datos."]
        elif "requiere hora inicial y final" in message:
            errors["hora_inicio_referencial"] = ["Completa la hora de inicio y la hora final."]
            errors["hora_fin_referencial"] = ["Completa la hora de inicio y la hora final."]
        elif "hora final debe ser posterior" in message:
            errors["hora_fin_referencial"] = [
                "La hora final debe ser posterior a la hora de inicio."
            ]
        else:
            errors["_"] = [message]
    return errors


def _build_payload(values: Mapping[str, Any]) -> ProfessionalApplicationForm:
    normalized = dict(values)
    if "dias_disponibles" in normalized:
        try:
            normalized["dias_disponibles"] = json.loads(str(normalized["dias_disponibles"]))
        except (TypeError, ValueError) as exc:
            raise _invalid_form(
                {"dias_disponibles": ["Selecciona días de disponibilidad válidos."]}
            ) from exc
    try:
        return ProfessionalApplicationForm.model_validate(normalized)
    except ValidationError as exc:
        raise _invalid_form(_application_field_errors(exc)) from exc


@router.post(
    "",
    response_model=ProfessionalApplicationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Enviar una postulación profesional con archivos privados validados",
)
async def post_professional_application(
    request: Request,
    uow: Uow,
    _: CsrfProtected,
) -> ProfessionalApplicationResponse:
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            if int(content_length) > MAX_REQUEST_BYTES:
                raise PayloadTooLargeError(
                    "PROFESSIONAL_APPLICATION_REQUEST_TOO_LARGE",
                    "La postulación supera el tamaño máximo permitido.",
                )
        except ValueError as exc:
            raise _invalid_form() from exc

    try:
        async with request.form(max_files=3, max_fields=24, max_part_size=64 * 1024) as form:
            allowed = _FORM_FIELDS | set(_FILE_FIELDS)
            if set(form.keys()) - allowed:
                raise _invalid_form({"_": ["El formulario contiene un dato que no se reconoce."]})

            values: dict[str, str] = {}
            for name in _FORM_FIELDS:
                submitted = form.getlist(name)
                if not submitted:
                    continue
                if len(submitted) != 1 or not isinstance(submitted[0], str):
                    raise _invalid_form({name: ["Revisa el valor ingresado en este campo."]})
                values[name] = submitted[0]
            payload = _build_payload(values)

            uploads: list[tuple[UploadKind, UploadFile]] = []
            for name, kind in _FILE_FIELDS.items():
                submitted = form.getlist(name)
                if not submitted:
                    continue
                if len(submitted) != 1 or not isinstance(submitted[0], UploadFile):
                    raise _invalid_form({name: ["Adjunta un solo archivo válido en este campo."]})
                upload = submitted[0]
                if not upload.filename and not upload.size:
                    continue
                uploads.append((kind, upload))

            storage: PrivateObjectStorage = request.app.state.professional_application_storage
            scanner: MalwareScanner = request.app.state.professional_application_scanner
            submission: ApplicationSubmission = await submit_professional_application(
                uow.session,
                form=payload,
                uploads=uploads,
                storage=storage,
                scanner=scanner,
            )
    except MultipartParseError as exc:
        raise BadRequestError(
            "PROFESSIONAL_APPLICATION_MULTIPART_INVALID",
            "El formulario de postulación no tiene un formato válido.",
        ) from exc
    except StarletteHTTPException as exc:
        if exc.status_code != status.HTTP_400_BAD_REQUEST:
            raise
        raise BadRequestError(
            "PROFESSIONAL_APPLICATION_MULTIPART_INVALID",
            "El formulario de postulación no tiene un formato válido.",
        ) from exc

    try:
        await uow.commit()
    except BaseException:
        await cleanup_objects(storage, submission.storage_keys)
        raise
    return submission.response
