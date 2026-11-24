"""Authenticated marketplace search returns a bounded public catalog."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_auth_sessions import cleanup_user, create_user
from tests.integration.api.test_company_registration import (
    _cleanup_registration,
    _login,
)
from tests.integration.api.test_financial_drafts import _register_company


async def _create_professional(
    session: AsyncSession,
    *,
    names: tuple[str, str],
    specialty_code: str,
    rate: int,
    profession: str,
    experience: int | None = 8,
    city: str = "Quito",
    modality: str = "VIRTUAL",
    application_state: str = "APROBADA",
    state: str = "ACTIVO",
    visible: bool = True,
    availability: str = "DISPONIBLE",
    account_state: str = "ACTIVO",
    verified_account: bool = True,
    active_service: bool = False,
) -> tuple[UUID, UUID, UUID, UUID]:
    user_id, email = await create_user(session, role_code="COLABORADOR", verified=verified_account)
    application_id = await session.scalar(
        text(
            "INSERT INTO public.postulacion_profesional "
            "(nombres,apellidos,correo,telefono,area_especializacion,cv_url,"
            "descripcion_profesional,modalidad_atencion,estado,reviewed_at) "
            "VALUES (:first,:last,:email,'0991234567','Servicios profesionales',"
            "'https://files.example/cv.pdf','Perfil profesional de prueba',:modality,"
            ":application_state,now()) RETURNING postulacion_id"
        ),
        {
            "first": names[0],
            "last": names[1],
            "email": email,
            "modality": modality,
            "application_state": application_state,
        },
    )
    await session.execute(
        text(
            "UPDATE public.usuario SET nombres=:first,apellidos=:last,estado=:state "
            "WHERE usuario_id=:id"
        ),
        {"first": names[0], "last": names[1], "state": account_state, "id": user_id},
    )
    specialty_id = await session.scalar(
        text("SELECT especialidad_id FROM public.especialidad_profesional WHERE codigo=:code"),
        {"code": specialty_code},
    )
    assert specialty_id is not None
    collaborator_id = await session.scalar(
        text(
            "INSERT INTO public.colaborador "
            "(usuario_id,postulacion_id,area_especializacion,profesion,cv_url,"
            "descripcion_profesional,modalidad_atencion,pais_atencion,ciudad_atencion,"
            "tarifa_referencial,anios_experiencia,visible_marketplace,estado,"
            "estado_disponibilidad) "
            "VALUES (:user_id,:application_id,'Servicios profesionales',:profession,"
            "'https://files.example/cv.pdf','Perfil profesional de prueba',:modality,"
            "'Ecuador',:city,:rate,:experience,:visible,:state,:availability) "
            "RETURNING colaborador_id"
        ),
        {
            "user_id": user_id,
            "application_id": application_id,
            "profession": profession,
            "modality": modality,
            "city": city,
            "rate": rate,
            "experience": experience,
            "visible": visible,
            "state": state,
            "availability": availability,
        },
    )
    await session.execute(
        text(
            "INSERT INTO public.colaborador_especialidad "
            "(colaborador_id,especialidad_id,es_principal,anios_experiencia,activo) "
            "VALUES (:collaborator_id,:specialty_id,true,8,true)"
        ),
        {"collaborator_id": collaborator_id, "specialty_id": specialty_id},
    )
    if active_service:
        await session.execute(
            text(
                "INSERT INTO public.servicio_profesional "
                "(colaborador_id,nombre,duracion_estimada_minutos,tarifa_referencial,"
                "modalidad,activo) VALUES (:id,'Asesoría inicial',60,:rate,:modality,true)"
            ),
            {"id": collaborator_id, "rate": rate, "modality": modality},
        )
    await session.commit()
    return user_id, application_id, collaborator_id, specialty_id


async def _add_published_review(
    session: AsyncSession,
    *,
    company_id: str,
    collaborator_id: UUID,
    rating: int,
) -> None:
    request_id = await session.scalar(
        text(
            "INSERT INTO public.solicitud_contacto "
            "(empresa_id,colaborador_id,descripcion,estado) "
            "VALUES (:company_id,:collaborator_id,'Review fixture','FINALIZADA') "
            "RETURNING solicitud_contacto_id"
        ),
        {"company_id": UUID(company_id), "collaborator_id": collaborator_id},
    )
    await session.execute(
        text(
            "INSERT INTO public.resena_colaborador "
            "(solicitud_contacto_id,calificacion,comentario,estado) "
            "VALUES (:request_id,:rating,'Review fixture','PUBLICADA')"
        ),
        {"request_id": request_id, "rating": rating},
    )
    await session.commit()


async def _cleanup_marketplace(
    session: AsyncSession,
    requester_id: UUID,
    company_id: str | None,
    profiles: list[tuple[UUID, UUID, UUID, UUID]],
) -> None:
    user_ids = [profile[0] for profile in profiles]
    application_ids = [profile[1] for profile in profiles]
    collaborator_ids = [profile[2] for profile in profiles]
    if collaborator_ids:
        await session.execute(
            text(
                "DELETE FROM public.cita appointment "
                "USING public.solicitud_contacto request "
                "WHERE appointment.solicitud_contacto_id=request.solicitud_contacto_id "
                "AND request.colaborador_id=ANY(:ids)"
            ),
            {"ids": collaborator_ids},
        )
        await session.execute(
            text("DELETE FROM public.horario_disponibilidad WHERE colaborador_id=ANY(:ids)"),
            {"ids": collaborator_ids},
        )
        await session.execute(
            text(
                "DELETE FROM public.resena_colaborador review "
                "USING public.solicitud_contacto request "
                "WHERE review.solicitud_contacto_id=request.solicitud_contacto_id "
                "AND request.colaborador_id=ANY(:ids)"
            ),
            {"ids": collaborator_ids},
        )
        await session.execute(
            text("DELETE FROM public.solicitud_contacto WHERE colaborador_id=ANY(:ids)"),
            {"ids": collaborator_ids},
        )
        await session.execute(
            text("DELETE FROM public.servicio_profesional WHERE colaborador_id=ANY(:ids)"),
            {"ids": collaborator_ids},
        )
        await session.execute(
            text("DELETE FROM public.colaborador_especialidad WHERE colaborador_id=ANY(:ids)"),
            {"ids": collaborator_ids},
        )
        await session.execute(
            text("DELETE FROM public.colaborador WHERE colaborador_id=ANY(:ids)"),
            {"ids": collaborator_ids},
        )
    if application_ids:
        await session.execute(
            text("DELETE FROM public.postulacion_profesional WHERE postulacion_id=ANY(:ids)"),
            {"ids": application_ids},
        )
    await session.commit()
    for user_id in user_ids:
        await cleanup_user(session, user_id)
    if company_id is not None:
        await _cleanup_registration(session, requester_id, company_id)
    else:
        await cleanup_user(session, requester_id)


async def test_professional_search_requires_session_and_returns_seeded_specialties(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            anonymous = await client.get("/api/v1/marketplace/professionals")
            await _login(client, email)
            response = await client.get("/api/v1/marketplace/professionals")

        assert anonymous.status_code == 401
        assert response.status_code == 200, response.text
        payload = response.json()
        assert payload["items"] == []
        assert payload["featured"] == []
        assert payload["total"] == 0
        assert payload["page"] == 0
        assert payload["page_size"] == 6
        assert payload["total_pages"] == 0
        assert {row["codigo"] for row in payload["especialidades"]} >= {
            "TRIBUTARIO",
            "CONTABILIDAD",
        }
    finally:
        await cleanup_user(db_session, user_id)


async def test_search_filters_public_profiles_sorts_and_bounds_pages(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    requester_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    profiles: list[tuple[UUID, UUID, UUID, UUID]] = []
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            company_id, _ = await _register_company(db_session, client, email)
            maria = await _create_professional(
                db_session,
                names=("María José", "Ramírez"),
                specialty_code="TRIBUTARIO",
                rate=35,
                profession="Abogada",
                experience=None,
                city="Guayaquil",
                active_service=True,
            )
            accountant = await _create_professional(
                db_session,
                names=("Ana", "Cordero"),
                specialty_code="CONTABILIDAD",
                rate=20,
                profession="Contadora",
                modality="PRESENCIAL",
            )
            labor_advisor = await _create_professional(
                db_session,
                names=("Jorge", "Paz"),
                specialty_code="LABORAL",
                rate=60,
                profession="Asesor laboral",
                experience=12,
                modality="AMBAS",
            )
            unverified_account = await _create_professional(
                db_session,
                names=("Correo", "Sin verificar"),
                specialty_code="TRIBUTARIO",
                rate=15,
                profession="Abogada",
                verified_account=False,
            )
            suspended = await _create_professional(
                db_session,
                names=("Suspendido", "Oculto"),
                specialty_code="TRIBUTARIO",
                rate=15,
                profession="Abogado",
                state="SUSPENDIDO",
            )
            invisible = await _create_professional(
                db_session,
                names=("No", "Visible"),
                specialty_code="TRIBUTARIO",
                rate=15,
                profession="Abogado",
                visible=False,
            )
            unavailable = await _create_professional(
                db_session,
                names=("No", "Disponible"),
                specialty_code="TRIBUTARIO",
                rate=15,
                profession="Abogado",
                availability="NO_DISPONIBLE",
            )
            not_approved = await _create_professional(
                db_session,
                names=("Pendiente", "Aprobación"),
                specialty_code="TRIBUTARIO",
                rate=15,
                profession="Abogado",
                application_state="PENDIENTE",
            )
            disabled_account = await _create_professional(
                db_session,
                names=("Cuenta", "Desactivada"),
                specialty_code="TRIBUTARIO",
                rate=15,
                profession="Abogado",
                account_state="INACTIVO",
            )
            profiles.extend(
                [
                    maria,
                    accountant,
                    labor_advisor,
                    unverified_account,
                    suspended,
                    invisible,
                    unavailable,
                    not_approved,
                    disabled_account,
                ]
            )
            await _add_published_review(
                db_session, company_id=company_id, collaborator_id=maria[2], rating=5
            )
            await _add_published_review(
                db_session, company_id=company_id, collaborator_id=labor_advisor[2], rating=3
            )
            await _add_published_review(
                db_session, company_id=company_id, collaborator_id=labor_advisor[2], rating=5
            )

            default = await client.get("/api/v1/marketplace/professionals")
            combined = await client.get(
                "/api/v1/marketplace/professionals",
                params={
                    "q": "maria jose",
                    "especialidad_id": str(maria[3]),
                    "modalidad": "VIRTUAL",
                    "calificacion_minima": "4.5",
                    "tarifa_maxima": "40",
                },
            )
            cheapest = await client.get(
                "/api/v1/marketplace/professionals",
                params={"orden": "MENOR_PRECIO", "page_size": 1},
            )
            clamped = await client.get(
                "/api/v1/marketplace/professionals", params={"page": 99, "page_size": 2}
            )
            wildcard = await client.get("/api/v1/marketplace/professionals", params={"q": "%"})
            injection = await client.get(
                "/api/v1/marketplace/professionals",
                params={"q": "' OR TRUE --", "page_size": 24},
            )
            virtual = await client.get(
                "/api/v1/marketplace/professionals", params={"modalidad": "VIRTUAL"}
            )
            mixed = await client.get(
                "/api/v1/marketplace/professionals", params={"modalidad": "AMBAS"}
            )
            most_reviewed = await client.get(
                "/api/v1/marketplace/professionals",
                params={"orden": "MAS_RESENAS", "page_size": 1},
            )
            top_rated = await client.get(
                "/api/v1/marketplace/professionals",
                params={"orden": "MEJOR_CALIFICADOS", "page_size": 1},
            )
            most_experienced = await client.get(
                "/api/v1/marketplace/professionals",
                params={"orden": "MAYOR_EXPERIENCIA", "page_size": 1},
            )

        assert default.status_code == 200, default.text
        assert default.json()["total"] == 3
        assert [item["id"] for item in default.json()["featured"]] == [
            str(maria[2]),
            str(labor_advisor[2]),
            str(accountant[2]),
        ]
        assert default.json()["items"][0]["tiene_servicios_activos"] is True
        assert default.json()["items"][0]["calificacion_promedio"] == 5
        assert default.json()["items"][0]["cantidad_resenas"] == 1
        assert default.json()["items"][0]["anios_experiencia"] == 8
        assert "correo" not in default.json()["items"][0]
        assert "cv_url" not in default.json()["items"][0]
        assert combined.status_code == 200, combined.text
        assert [item["id"] for item in combined.json()["items"]] == [str(maria[2])]
        assert cheapest.json()["items"][0]["id"] == str(accountant[2])
        assert cheapest.json()["items"][0]["tiene_servicios_activos"] is False
        assert clamped.json()["page"] == 2
        assert len(clamped.json()["items"]) == 1
        assert wildcard.json()["items"] == []
        assert injection.status_code == 200, injection.text
        assert injection.json()["items"] == []
        assert virtual.json()["total"] == 2
        assert mixed.json()["total"] == 1
        assert mixed.json()["items"][0]["id"] == str(labor_advisor[2])
        assert most_reviewed.json()["items"][0]["id"] == str(labor_advisor[2])
        assert top_rated.json()["items"][0]["id"] == str(maria[2])
        assert most_experienced.json()["items"][0]["id"] == str(labor_advisor[2])
    finally:
        await _cleanup_marketplace(db_session, requester_id, company_id, profiles)


async def test_marketplace_requires_company_role_and_marketplace_entitlement(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    collaborator_id, collaborator_email = await create_user(db_session, role_code="COLABORADOR")
    essential_id, essential_email = await create_user(db_session)
    await db_session.execute(
        text(
            "INSERT INTO public.suscripcion (usuario_id,plan_id,estado,fecha_inicio,fecha_fin) "
            "SELECT :user_id,plan_id,'ACTIVA',CURRENT_DATE,NULL FROM public.plan "
            "WHERE codigo='ESENCIAL'"
        ),
        {"user_id": essential_id},
    )
    await db_session.commit()
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as collaborator_client:
            await _login(collaborator_client, collaborator_email)
            wrong_role = await collaborator_client.get("/api/v1/marketplace/professionals")
        async with api_client(settings) as essential_client:
            await _login(essential_client, essential_email)
            missing_module = await essential_client.get("/api/v1/marketplace/professionals")

        assert wrong_role.status_code == 403
        assert wrong_role.json()["error"]["code"] == "MARKETPLACE_FORBIDDEN"
        assert missing_module.status_code == 403
        assert missing_module.json()["error"]["code"] == "MARKETPLACE_MODULE_FORBIDDEN"
    finally:
        await cleanup_user(db_session, collaborator_id)
        await cleanup_user(db_session, essential_id)


async def test_marketplace_rejects_invalid_filter_and_unbounded_page_size(
    migrated_database: str,
    db_session: AsyncSession,
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    try:
        async with api_client(settings) as client:
            await _login(client, email)
            too_many = await client.get(
                "/api/v1/marketplace/professionals", params={"page_size": 100}
            )
            invalid_modality = await client.get(
                "/api/v1/marketplace/professionals", params={"modalidad": "REMOTE"}
            )
            invalid_rating = await client.get(
                "/api/v1/marketplace/professionals", params={"calificacion_minima": 8}
            )
        assert too_many.status_code == 422
        assert invalid_modality.status_code == 422
        assert invalid_rating.status_code == 422
    finally:
        await cleanup_user(db_session, user_id)
