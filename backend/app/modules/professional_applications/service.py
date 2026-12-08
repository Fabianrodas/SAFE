"""Application submission orchestration and compensating object cleanup."""

import logging
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.datastructures import UploadFile

from app.core.errors import PayloadTooLargeError, ServiceUnavailableError, UnprocessableError
from app.modules.notifications.events import AdminEvent, notify_admins
from app.modules.professional_applications.files import (
    MAX_FILE_BYTES,
    PrivateObjectStorage,
    SanitizedUpload,
    ScannerUnavailable,
    UploadKind,
    UploadTooLargeError,
    UploadValidationError,
    validate_upload,
)
from app.modules.professional_applications.forms import (
    ProfessionalApplicationForm,
    ProfessionalApplicationResponse,
)

MAX_REQUEST_BYTES = 28 * 1024 * 1024
logger = logging.getLogger(__name__)


class MalwareScanner(Protocol):
    async def scan(self, content: bytes) -> bool: ...


@dataclass(frozen=True, slots=True)
class ApplicationSubmission:
    response: ProfessionalApplicationResponse
    storage_keys: tuple[str, ...]


async def cleanup_objects(storage: PrivateObjectStorage, keys: Sequence[str]) -> None:
    for key in reversed(keys):
        try:
            await storage.delete(key)
        except Exception as exc:
            logger.error("Could not remove orphaned professional application object", exc_info=exc)
            continue


def _field_for_upload(kind: UploadKind) -> str:
    return {
        UploadKind.CV: "cv",
        UploadKind.CREDENTIAL: "credencial",
        UploadKind.PHOTO: "foto",
    }[kind]


async def _read_upload(kind: UploadKind, upload: UploadFile) -> SanitizedUpload:
    filename = upload.filename or ""
    try:
        raw = await upload.read(MAX_FILE_BYTES[kind] + 1)
        if len(raw) > MAX_FILE_BYTES[kind]:
            raise UploadTooLargeError("File is too large")
        return validate_upload(kind, filename, raw)
    except UploadTooLargeError as exc:
        raise PayloadTooLargeError(
            "PROFESSIONAL_APPLICATION_FILE_TOO_LARGE",
            "El archivo supera el límite permitido.",
            field_errors={_field_for_upload(kind): ["El archivo supera el límite permitido."]},
        ) from exc
    except UploadValidationError as exc:
        raise UnprocessableError(
            "PROFESSIONAL_APPLICATION_FILE_INVALID",
            "Revisa el tipo, nombre y contenido de los archivos.",
            field_errors={
                _field_for_upload(kind): ["Revisa el tipo y el contenido de este archivo."]
            },
        ) from exc


async def submit_professional_application(
    session: AsyncSession,
    *,
    form: ProfessionalApplicationForm,
    uploads: Sequence[tuple[UploadKind, UploadFile]],
    storage: PrivateObjectStorage,
    scanner: MalwareScanner,
) -> ApplicationSubmission:
    if not any(kind is UploadKind.CV for kind, _ in uploads):
        raise UnprocessableError(
            "PROFESSIONAL_APPLICATION_CV_REQUIRED",
            "La hoja de vida en PDF es obligatoria.",
            field_errors={"cv": ["Adjunta tu hoja de vida en PDF."]},
        )

    email = str(form.correo).strip().lower()
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:email, 0))"),
        {"email": email},
    )
    existing = (
        (
            await session.execute(
                text(
                    "SELECT postulacion_id,created_at,estado FROM public.postulacion_profesional "
                    "WHERE lower(correo)=:email AND estado IN "
                    "('PENDIENTE','EN_REVISION','APROBADA') "
                    "ORDER BY created_at DESC LIMIT 1"
                ),
                {"email": email},
            )
        )
        .mappings()
        .first()
    )
    if existing is not None:
        response = ProfessionalApplicationResponse(
            id=existing["postulacion_id"],
            estado=existing["estado"],
            created_at=existing["created_at"],
        )
        return ApplicationSubmission(response=response, storage_keys=())

    sanitized: list[SanitizedUpload] = []
    for kind, upload in uploads:
        file = await _read_upload(kind, upload)
        try:
            infected = await scanner.scan(file.content)
        except (ScannerUnavailable, OSError, TimeoutError) as exc:
            raise ServiceUnavailableError(
                "PROFESSIONAL_APPLICATION_SCANNER_UNAVAILABLE",
                "No pudimos validar los archivos. Intenta nuevamente más tarde.",
            ) from exc
        if infected:
            raise UnprocessableError(
                "PROFESSIONAL_APPLICATION_FILE_INFECTED",
                "Uno de los archivos no superó la validación de seguridad.",
                field_errors={
                    _field_for_upload(kind): ["Este archivo no superó la validación de seguridad."]
                },
            )
        sanitized.append(file)

    application_id = uuid4()
    metadata: list[tuple[UUID, SanitizedUpload, str]] = []
    stored_keys: list[str] = []
    try:
        for file in sanitized:
            asset_id = uuid4()
            key = f"applications/{application_id}/{asset_id}"
            # A failed response may follow a successful remote write (lost ACK),
            # so cleanup must attempt deletion even when put raises.
            stored_keys.append(key)
            try:
                await storage.put(key, file.content, file.content_type, file.sha256)
            except Exception as exc:
                raise ServiceUnavailableError(
                    "PROFESSIONAL_APPLICATION_STORAGE_UNAVAILABLE",
                    "No pudimos guardar los archivos. Intenta nuevamente más tarde.",
                ) from exc
            metadata.append((asset_id, file, key))

        row = (
            (
                await session.execute(
                    text(
                        "INSERT INTO public.postulacion_profesional "
                        "(postulacion_id,nombres,apellidos,correo,telefono,pais,ciudad,"
                        "area_especializacion,especialidad_principal,trabajo_actual,cv_url,"
                        "numero_licencia,entidad_emisora,archivo_credencial_url,como_llego_safe,"
                        "descripcion_profesional,modalidad_atencion,tarifa_referencial,"
                        "dias_disponibles,hora_inicio_referencial,hora_fin_referencial,"
                        "acepta_validacion,acepta_terminos,estado) "
                        "VALUES (:id,:nombres,:apellidos,:correo,:telefono,:pais,:ciudad,"
                        ":area,:especialidad,:trabajo,NULL,:licencia,:entidad,NULL,:origen,"
                        ":descripcion,CAST(:modalidad AS public.modalidad_atencion_enum),"
                        ":tarifa,CAST(:dias AS smallint[]),CAST(:hora_inicio AS time),"
                        "CAST(:hora_fin AS time),true,true,'PENDIENTE') "
                        "RETURNING created_at"
                    ),
                    {
                        "id": application_id,
                        "nombres": form.nombres,
                        "apellidos": form.apellidos,
                        "correo": str(form.correo).lower(),
                        "telefono": form.telefono,
                        "pais": form.pais,
                        "ciudad": form.ciudad,
                        "area": form.area_especializacion,
                        "especialidad": form.especialidad_principal,
                        "trabajo": form.trabajo_actual,
                        "licencia": form.numero_licencia,
                        "entidad": form.entidad_emisora,
                        "origen": form.como_llego_safe,
                        "descripcion": form.descripcion_profesional,
                        "modalidad": form.modalidad_atencion,
                        "tarifa": form.tarifa_referencial,
                        "dias": form.dias_disponibles,
                        "hora_inicio": form.hora_inicio_referencial,
                        "hora_fin": form.hora_fin_referencial,
                    },
                )
            )
            .mappings()
            .one()
        )

        for asset_id, file, key in metadata:
            await session.execute(
                text(
                    "INSERT INTO public.postulacion_archivo "
                    "(archivo_id,postulacion_id,tipo,storage_key,nombre_original,content_type,"
                    "size_bytes,sha256,scan_status,scanner) "
                    "VALUES (:asset_id,:application_id,:kind,:key,:name,:content_type,"
                    ":size,:sha256,'LIMPIO','CLAMAV')"
                ),
                {
                    "asset_id": asset_id,
                    "application_id": application_id,
                    "kind": file.kind.value,
                    "key": key,
                    "name": file.original_name,
                    "content_type": file.content_type,
                    "size": len(file.content),
                    "sha256": file.sha256,
                },
            )
        await notify_admins(
            session,
            event=AdminEvent.NEW_APPLICATION,
            subject_id=application_id,
            title="Nueva postulación profesional",
            message=(
                f"{form.nombres} {form.apellidos} postuló como {form.especialidad_principal}. "
                "Revisa su expediente."
            ),
            destination=f"/app/admin/usuarios?tab=applications&postulacion={application_id}",
        )
        response = ProfessionalApplicationResponse(
            id=application_id,
            estado="PENDIENTE",
            created_at=row["created_at"],
        )
        return ApplicationSubmission(response=response, storage_keys=tuple(stored_keys))
    except BaseException:
        await cleanup_objects(storage, stored_keys)
        raise
