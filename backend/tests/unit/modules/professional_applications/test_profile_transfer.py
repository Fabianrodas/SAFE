from uuid import uuid4

from app.modules.marketplace.profiles import _public_cv_url, _public_https_url
from app.modules.professional_applications.lifecycle import _build_collaborator_values


def test_approval_keeps_private_files_attached_to_the_collaborator_profile() -> None:
    user_id = uuid4()
    application_id = uuid4()
    application = {
        "area_especializacion": "Contabilidad",
        "especialidad_principal": "Tributación",
        "trabajo_actual": "Consultora independiente",
        "cv_locator": "applications/app-1/cv.pdf",
        "credential_locator": "applications/app-1/credential.pdf",
        "photo_locator": "applications/app-1/photo.jpg",
        "numero_licencia": "LIC-123",
        "entidad_emisora": "Colegio profesional",
        "descripcion_profesional": "Asesora a pequeñas empresas.",
        "modalidad_atencion": "VIRTUAL",
        "pais": "Ecuador",
        "ciudad": "Quito",
        "tarifa_referencial": 80,
    }

    values = _build_collaborator_values(
        application,
        user_id=user_id,
        application_id=application_id,
    )

    assert values["cv_locator"] == "applications/app-1/cv.pdf"
    assert values["credential_locator"] == "applications/app-1/credential.pdf"
    assert values["photo_locator"] == "applications/app-1/photo.jpg"
    assert values["user_id"] == user_id
    assert values["application_id"] == application_id
    assert _public_cv_url(values["cv_locator"], visible=True) is None
    assert _public_https_url(values["photo_locator"]) is None
    assert _public_https_url(values["credential_locator"]) is None
