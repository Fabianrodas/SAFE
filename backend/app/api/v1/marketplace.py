"""Company marketplace search API."""

from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status

from app.api.v1.auth import require_current_session
from app.core.csrf import require_csrf_token
from app.core.errors import ServiceUnavailableError
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.marketplace.company_requests import (
    cancel_company_marketplace_request,
    get_company_marketplace_request,
    list_company_marketplace_requests,
)
from app.modules.marketplace.company_reviews import create_company_marketplace_review
from app.modules.marketplace.payments import (
    create_marketplace_checkout,
    get_marketplace_payment_status,
    marketplace_mock_checkout_enabled,
)
from app.modules.marketplace.profiles import (
    get_marketplace_availability,
    get_marketplace_public_profile,
    list_marketplace_reviews,
)
from app.modules.marketplace.rescheduling import (
    create_reschedule_proposal,
    decide_reschedule_proposal,
    withdraw_reschedule_proposal,
)
from app.modules.marketplace.reservations import create_marketplace_reservation
from app.modules.marketplace.schemas import (
    MarketplaceAvailabilityResponse,
    MarketplaceCheckoutRequest,
    MarketplaceCompanyRequest,
    MarketplaceCompanyRequestsResponse,
    MarketplaceCompanyReview,
    MarketplaceCompanyReviewCreate,
    MarketplacePaymentStatusResponse,
    MarketplaceProfileResponse,
    MarketplaceRequestCancelRequest,
    MarketplaceRequestState,
    MarketplaceRescheduleDecisionRequest,
    MarketplaceRescheduleProposal,
    MarketplaceRescheduleProposalRequest,
    MarketplaceReservationRequest,
    MarketplaceReservationResponse,
    MarketplaceReviewsResponse,
    MarketplaceSearchResponse,
)
from app.modules.marketplace.search import search_marketplace_professionals

router = APIRouter(prefix="/marketplace", tags=["marketplace"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


@router.get(
    "/requests",
    response_model=MarketplaceCompanyRequestsResponse,
    summary="Listar solicitudes de la empresa activa",
)
async def get_company_marketplace_requests(
    uow: Uow,
    authenticated: CurrentSession,
    estado: Annotated[MarketplaceRequestState | None, Query()] = None,
    page: Annotated[int, Query(ge=1, le=100_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 10,
) -> MarketplaceCompanyRequestsResponse:
    return await list_company_marketplace_requests(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        state=estado,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/requests/{request_id}",
    response_model=MarketplaceCompanyRequest,
    summary="Consultar una solicitud propia con contacto condicionado por su estado",
)
async def get_company_marketplace_request_detail(
    request_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> MarketplaceCompanyRequest:
    return await get_company_marketplace_request(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        request_id=request_id,
    )


@router.post(
    "/requests/{request_id}/cancel",
    response_model=MarketplaceCompanyRequest,
    summary="Cancelar una solicitud propia o una cita futura",
)
async def post_company_marketplace_request_cancel(
    request_id: UUID,
    payload: MarketplaceRequestCancelRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _: CsrfProtected,
) -> MarketplaceCompanyRequest:
    cancelled = await cancel_company_marketplace_request(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        request_id=request_id,
        payload=payload,
        environment=request.app.state.settings.environment,
    )
    await uow.commit()
    return cancelled


@router.post(
    "/requests/{request_id}/reschedule",
    response_model=MarketplaceRescheduleProposal,
    status_code=status.HTTP_201_CREATED,
    summary="Proponer un nuevo horario para una cita",
)
async def post_company_reschedule_proposal(
    request_id: UUID,
    payload: MarketplaceRescheduleProposalRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _: CsrfProtected,
) -> MarketplaceRescheduleProposal:
    proposal = await create_reschedule_proposal(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        request_id=request_id,
        party="EMPRESA",
        payload=payload,
    )
    await uow.commit()
    return proposal


@router.post(
    "/requests/{request_id}/reschedule/{proposal_id}/respond",
    response_model=MarketplaceRescheduleProposal,
)
async def post_company_reschedule_response(
    request_id: UUID,
    proposal_id: UUID,
    payload: MarketplaceRescheduleDecisionRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _: CsrfProtected,
) -> MarketplaceRescheduleProposal:
    proposal = await decide_reschedule_proposal(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        request_id=request_id,
        proposal_id=proposal_id,
        party="EMPRESA",
        payload=payload,
    )
    await uow.commit()
    return proposal


@router.post(
    "/requests/{request_id}/reschedule/{proposal_id}/withdraw",
    response_model=MarketplaceRescheduleProposal,
)
async def post_company_reschedule_withdrawal(
    request_id: UUID,
    proposal_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _: CsrfProtected,
) -> MarketplaceRescheduleProposal:
    proposal = await withdraw_reschedule_proposal(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        request_id=request_id,
        proposal_id=proposal_id,
        party="EMPRESA",
    )
    await uow.commit()
    return proposal


@router.post(
    "/requests/{request_id}/reviews",
    response_model=MarketplaceCompanyReview,
    status_code=status.HTTP_201_CREATED,
    summary="Publicar una reseña de una solicitud propia completada",
)
async def post_company_marketplace_review(
    request_id: UUID,
    payload: MarketplaceCompanyReviewCreate,
    uow: Uow,
    authenticated: CurrentSession,
    _: CsrfProtected,
) -> MarketplaceCompanyReview:
    review = await create_company_marketplace_review(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        request_id=request_id,
        payload=payload,
    )
    await uow.commit()
    return review


@router.post(
    "/requests/{request_id}/checkout-intents",
    response_model=MarketplacePaymentStatusResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un intento de pago Marketplace con importe cotizado por servidor",
)
async def post_marketplace_checkout_intent(
    request_id: UUID,
    payload: MarketplaceCheckoutRequest,
    request: Request,
    response: Response,
    idempotency_key: Annotated[
        str,
        Header(
            alias="Idempotency-Key",
            min_length=16,
            max_length=120,
            pattern=r"^[A-Za-z0-9._:-]+$",
        ),
    ],
    uow: Uow,
    authenticated: CurrentSession,
    _: CsrfProtected,
) -> MarketplacePaymentStatusResponse:
    simulacion_permitida = marketplace_mock_checkout_enabled(
        request.app.state.settings.environment, request.app.state.settings.payment_provider
    )
    if not simulacion_permitida:
        raise ServiceUnavailableError(
            "PAYMENT_PROVIDER_NOT_CONFIGURED",
            "El proveedor de pago de Marketplace todavía no está habilitado.",
        )
    payment, created = await create_marketplace_checkout(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        request_id=request_id,
        idempotency_key=idempotency_key,
        simulacion_permitida=simulacion_permitida,
    )
    await uow.commit()
    if not created:
        response.status_code = status.HTTP_200_OK
    return payment


@router.get(
    "/requests/{request_id}/payment-status",
    response_model=MarketplacePaymentStatusResponse,
    summary="Consultar el pago y estado de una solicitud propia",
)
async def get_marketplace_request_payment_status(
    request_id: UUID,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
) -> MarketplacePaymentStatusResponse:
    return await get_marketplace_payment_status(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        request_id=request_id,
        simulacion_permitida=marketplace_mock_checkout_enabled(
            request.app.state.settings.environment, request.app.state.settings.payment_provider
        ),
    )


@router.post(
    "/professionals/{professional_id}/requests",
    response_model=MarketplaceReservationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear una solicitud de servicio con retención temporal de horario",
)
async def post_marketplace_reservation(
    professional_id: UUID,
    payload: MarketplaceReservationRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _: CsrfProtected,
    idempotency_key: Annotated[
        str,
        Header(
            alias="Idempotency-Key",
            min_length=16,
            max_length=128,
            pattern=r"^[A-Za-z0-9._:-]+$",
        ),
    ],
) -> MarketplaceReservationResponse:
    if not marketplace_mock_checkout_enabled(
        request.app.state.settings.environment, request.app.state.settings.payment_provider
    ):
        raise ServiceUnavailableError(
            "PAYMENT_PROVIDER_NOT_CONFIGURED",
            "El proveedor de pago de Marketplace todavía no está habilitado.",
        )
    reservation = await create_marketplace_reservation(
        uow.session,
        user_id=authenticated.user_id,
        session_id=authenticated.session_id,
        active_company_id=authenticated.active_company_id,
        professional_id=professional_id,
        request=payload,
        idempotency_key=idempotency_key,
    )
    await uow.commit()
    return reservation


@router.get(
    "/professionals",
    response_model=MarketplaceSearchResponse,
    summary="Buscar profesionales aprobados disponibles en el marketplace",
)
async def get_marketplace_professionals(
    uow: Uow,
    authenticated: CurrentSession,
    q: Annotated[str | None, Query(max_length=100)] = None,
    especialidad_id: UUID | None = None,
    modalidad: Literal["VIRTUAL", "PRESENCIAL", "AMBAS"] | None = None,
    calificacion_minima: Annotated[Decimal | None, Query(ge=0, le=5)] = None,
    tarifa_maxima: Annotated[Decimal | None, Query(ge=0, le=1_000_000_000)] = None,
    orden: Literal[
        "RELEVANCIA",
        "MEJOR_CALIFICADOS",
        "MAS_RESENAS",
        "MENOR_PRECIO",
        "MAYOR_EXPERIENCIA",
    ] = "RELEVANCIA",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=24)] = 6,
) -> MarketplaceSearchResponse:
    return await search_marketplace_professionals(
        uow.session,
        authenticated.user_id,
        query=q,
        specialty_id=especialidad_id,
        modality=modalidad,
        minimum_rating=calificacion_minima,
        maximum_rate=tarifa_maxima,
        sort=orden,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/professionals/{professional_id}",
    response_model=MarketplaceProfileResponse,
    summary="Consultar la ficha pública permitida de un profesional",
)
async def get_marketplace_professional_profile(
    professional_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
) -> MarketplaceProfileResponse:
    return await get_marketplace_public_profile(
        uow.session,
        authenticated.user_id,
        professional_id,
    )


@router.get(
    "/professionals/{professional_id}/reviews",
    response_model=MarketplaceReviewsResponse,
    summary="Listar reseñas publicadas de un profesional",
)
async def get_marketplace_professional_reviews(
    professional_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    calificacion: Annotated[int | None, Query(ge=1, le=5)] = None,
    orden: Literal["RECIENTES", "MEJOR_VALORADAS"] = "RECIENTES",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=24)] = 6,
) -> MarketplaceReviewsResponse:
    return await list_marketplace_reviews(
        uow.session,
        authenticated.user_id,
        professional_id,
        rating=calificacion,
        sort=orden,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/professionals/{professional_id}/availability",
    response_model=MarketplaceAvailabilityResponse,
    summary="Consultar slots públicos derivados de duración y agenda",
)
async def get_marketplace_professional_availability(
    professional_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    service_id: UUID,
    fecha_desde: date | None = None,
    dias: Annotated[int, Query(ge=1, le=30)] = 30,
) -> MarketplaceAvailabilityResponse:
    return await get_marketplace_availability(
        uow.session,
        authenticated.user_id,
        professional_id,
        service_id,
        start_date=fecha_desde,
        days=dias,
    )
