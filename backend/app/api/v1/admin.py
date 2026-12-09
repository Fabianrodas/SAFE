"""Endpoints de autorización y verificación reforzada para la propia sesión ADMIN."""

import logging
from collections.abc import Callable
from datetime import date, datetime
from typing import Annotated, Any, Literal
from urllib.parse import quote
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import BaseModel

from app.api.v1.auth import require_current_session
from app.core.authorization import AdminAccess, require_admin_permissions
from app.core.csrf import require_csrf_token
from app.core.email import LocalFileEmailAdapter
from app.core.errors import (
    BadRequestError,
    ForbiddenError,
    RateLimitedError,
    ServiceUnavailableError,
)
from app.db.unit_of_work import UnitOfWork, get_unit_of_work
from app.modules.admin.application_schemas import (
    AdminApplicationActivationResendResponse,
    AdminApplicationDetail,
    AdminApplicationReviewRequest,
    AdminApplicationReviewResponse,
    AdminApplicationsPage,
    ApplicationFileKind,
    ApplicationListOrder,
    ApplicationState,
)
from app.modules.admin.applications import (
    get_admin_application,
    get_admin_application_file,
    list_admin_applications,
)
from app.modules.admin.communication_schemas import (
    AdminCommunicationResponse,
    AdminCommunicationWrite,
)
from app.modules.admin.communications import (
    change_admin_communication_state,
    create_admin_communication,
    list_admin_communications,
    update_admin_communication,
)
from app.modules.admin.dashboard_metrics import (
    get_admin_dashboard_metrics as read_admin_dashboard_metrics,
)
from app.modules.admin.dashboard_schemas import AdminDashboardMetricsResponse
from app.modules.admin.financial_catalog import (
    FinancialCollection,
    FinancialWrite,
    create_admin_financial_record,
    list_admin_financial_catalog,
    update_admin_financial_record,
)
from app.modules.admin.financial_catalog_responses import (
    AdminFinancialBenchmarkResponse,
    AdminFinancialCatalogResponse,
    AdminFinancialClusterConceptResponse,
    AdminFinancialClusterIndicatorResponse,
    AdminFinancialConceptResponse,
    AdminFinancialIndicatorResponse,
    AdminFinancialMagnitudeResponse,
)
from app.modules.admin.financial_catalog_schemas import (
    AdminFinancialBenchmarkWrite,
    AdminFinancialClusterConceptWrite,
    AdminFinancialClusterIndicatorWrite,
    AdminFinancialConceptWrite,
    AdminFinancialIndicatorWrite,
    AdminFinancialMagnitudeWrite,
)
from app.modules.admin.health_methodology import (
    AdminHealthMethodologyResponse,
    AdminHealthMethodologyWrite,
    get_health_methodology,
    set_health_methodology,
)
from app.modules.admin.management import (
    list_managed_collaborators,
    list_managed_companies,
    list_managed_users,
    update_managed_user_state,
)
from app.modules.admin.management_schemas import (
    AccountState,
    AdminManagedCollaboratorsPage,
    AdminManagedCompaniesPage,
    AdminManagedUsersPage,
    AdminManagedUserStatePatch,
    AdminManagedUserStateResponse,
    CollaboratorState,
    CompanyState,
)
from app.modules.admin.master_catalog import (
    create_admin_master_record,
    list_admin_master_catalog,
    update_admin_master_record,
)
from app.modules.admin.master_catalog_responses import (
    AdminMasterCatalogResponse,
    AdminMasterRecordResponse,
)
from app.modules.admin.master_catalog_schemas import MasterCollection
from app.modules.admin.normative import (
    create_admin_normative_norm,
    create_admin_normative_obligation,
    create_admin_normative_parameter,
    create_admin_normative_rule,
    list_admin_normative_catalog,
    publish_admin_normative_rule,
    review_admin_normative_rule,
    submit_admin_normative_rule_for_review,
    update_admin_normative_norm,
    update_admin_normative_obligation,
    update_admin_normative_parameter,
    update_admin_normative_rule,
)
from app.modules.admin.normative_responses import (
    AdminNormativeCatalogResponse,
    AdminNormativeNormResponse,
    AdminNormativeObligationResponse,
    AdminNormativeParameterResponse,
    AdminNormativeRuleResponse,
)
from app.modules.admin.normative_schemas import (
    AdminNormativeNormWrite,
    AdminNormativeObligationWrite,
    AdminNormativeParameterWrite,
    AdminNormativeRulePublish,
    AdminNormativeRuleReviewRequest,
    AdminNormativeRuleReviewWrite,
    AdminNormativeRuleWrite,
)
from app.modules.admin.operations import (
    list_admin_operations,
    list_admin_security_alerts,
    resolve_admin_incident,
)
from app.modules.admin.operations_schemas import (
    AdminOperationalIncidentResponse,
    AdminOperationsAuditResponse,
    AdminSecurityAlertsResponse,
)
from app.modules.admin.plan_response_schemas import (
    AdminPlanResponse,
    AdminPlansCatalogResponse,
    AdminRolePermissionsResponse,
)
from app.modules.admin.plan_schemas import AdminPlanWrite
from app.modules.admin.plans import (
    create_admin_plan,
    delete_admin_plan,
    list_admin_plans,
    list_role_permissions,
    update_admin_plan,
)
from app.modules.admin.simulation_catalog import (
    create_admin_simulation_result,
    create_admin_simulation_scenario,
    create_admin_simulation_variable,
    list_admin_simulation_catalog,
    update_admin_simulation_result,
    update_admin_simulation_scenario,
    update_admin_simulation_variable,
)
from app.modules.admin.simulation_catalog_responses import (
    AdminSimulationCatalogResponse,
    AdminSimulationResultResponse,
    AdminSimulationScenarioResponse,
    AdminSimulationVariableResponse,
)
from app.modules.admin.simulation_catalog_schemas import (
    AdminSimulationResultWrite,
    AdminSimulationScenarioWrite,
    AdminSimulationVariableWrite,
)
from app.modules.admin.tutorial_schemas import (
    AdminTutorialCatalogResponse,
    AdminTutorialResponse,
    AdminTutorialWrite,
)
from app.modules.admin.tutorials import (
    create_admin_tutorial,
    delete_admin_tutorial,
    get_admin_tutorial,
    list_admin_tutorial_catalog,
    update_admin_tutorial,
)
from app.modules.identity.admin_authorization import (
    load_admin_access,
    perform_admin_step_up,
    read_admin_authorization,
)
from app.modules.identity.deletion_requests import (
    AdminDeletionRequestsPage,
    DeletionRequestResolve,
    DeletionRequestState,
    DeletionRequestView,
    list_deletion_requests,
    resolve_deletion_request,
)
from app.modules.identity.schemas import MfaCodeRequest
from app.modules.identity.sessions import AuthenticatedSession
from app.modules.professional_applications.files import PrivateObjectStorage
from app.modules.professional_applications.lifecycle import (
    resend_collaborator_activation,
    review_professional_application,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["admin"])
Uow = Annotated[UnitOfWork, Depends(get_unit_of_work)]
CurrentSession = Annotated[AuthenticatedSession, Depends(require_current_session)]
CsrfProtected = Annotated[None, Depends(require_csrf_token)]


class AdminAuthorizationResponse(BaseModel):
    permissions: list[str]
    step_up_valid_until: datetime | None


async def current_admin_access(uow: Uow, authenticated: CurrentSession) -> AdminAccess:
    return await load_admin_access(uow.session, authenticated)


def require_admin_permission(code: str, *, step_up: bool = False) -> Callable[..., Any]:
    """Dependency para permisos exactos cargados de DB en cada request."""

    async def dependency(
        access: Annotated[AdminAccess, Depends(current_admin_access)],
    ) -> AdminAccess:
        require_admin_permissions(access, {code}, step_up=step_up)
        return access

    return dependency


AdminAccessRequired = Annotated[AdminAccess, Depends(require_admin_permission("ADMIN_ACCESS"))]
AdminStepUpRequired = Annotated[
    AdminAccess, Depends(require_admin_permission("ADMIN_ACCESS", step_up=True))
]


@router.get(
    "/dashboard-metrics",
    summary="Consultar métricas agregadas del panel Admin",
    response_model=AdminDashboardMetricsResponse,
)
async def get_admin_dashboard_metrics_endpoint(
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, Any]:
    return await read_admin_dashboard_metrics(uow.session)


async def _create_financial_record(
    collection: FinancialCollection,
    payload: FinancialWrite,
    uow: Uow,
    authenticated: CurrentSession,
) -> dict[str, Any]:
    result = await create_admin_financial_record(
        uow.session,
        collection,
        payload,
        actor_id=authenticated.user_id,
    )
    await uow.commit()
    return result


async def _update_financial_record(
    collection: FinancialCollection,
    record_id: UUID,
    payload: FinancialWrite,
    uow: Uow,
    authenticated: CurrentSession,
) -> dict[str, Any]:
    result = await update_admin_financial_record(
        uow.session,
        collection,
        record_id,
        payload,
        actor_id=authenticated.user_id,
    )
    await uow.commit()
    return result


@router.get(
    "/financial-catalog",
    response_model=AdminFinancialCatalogResponse,
    summary="Consultar configuración financiera administrativa",
)
async def get_admin_financial_catalog(
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, Any]:
    return await list_admin_financial_catalog(uow.session)


@router.get(
    "/master-catalog",
    response_model=AdminMasterCatalogResponse,
    response_model_exclude_unset=True,
    summary="Consultar los catálogos maestros administrativos",
)
async def get_admin_master_catalog(
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, Any]:
    return await list_admin_master_catalog(uow.session)


@router.post(
    "/master-catalog/{collection}",
    response_model=AdminMasterRecordResponse,
    response_model_exclude_unset=True,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un registro en un catálogo maestro",
)
async def post_admin_master_catalog_record(
    collection: MasterCollection,
    payload: dict[str, Any],
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await create_admin_master_record(
        uow.session, collection, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.put(
    "/master-catalog/{collection}/{record_id}",
    response_model=AdminMasterRecordResponse,
    response_model_exclude_unset=True,
    summary="Actualizar un catálogo maestro",
)
async def put_admin_master_catalog_record(
    collection: MasterCollection,
    record_id: UUID,
    payload: dict[str, Any],
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await update_admin_master_record(
        uow.session, collection, record_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.get(
    "/financial-catalog/health-methodology",
    response_model=AdminHealthMethodologyResponse,
    summary="Consultar la metodología de salud financiera vigente",
)
async def get_admin_health_methodology(
    uow: Uow,
    _access: AdminAccessRequired,
) -> AdminHealthMethodologyResponse:
    return await get_health_methodology(uow.session)


@router.put(
    "/financial-catalog/health-methodology",
    response_model=AdminHealthMethodologyResponse,
    summary="Validar o retirar la metodología de salud financiera",
)
async def put_admin_health_methodology(
    payload: AdminHealthMethodologyWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> AdminHealthMethodologyResponse:
    result = await set_health_methodology(uow.session, payload, actor_id=authenticated.user_id)
    await uow.commit()
    return result


@router.post(
    "/financial-catalog/concepts",
    response_model=AdminFinancialConceptResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un concepto financiero",
)
async def post_admin_financial_concept(
    payload: AdminFinancialConceptWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _create_financial_record("concepts", payload, uow, authenticated)


@router.put(
    "/financial-catalog/concepts/{record_id}",
    response_model=AdminFinancialConceptResponse,
    summary="Actualizar un concepto financiero",
)
async def put_admin_financial_concept(
    record_id: UUID,
    payload: AdminFinancialConceptWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _update_financial_record("concepts", record_id, payload, uow, authenticated)


@router.post(
    "/financial-catalog/cluster-concepts",
    response_model=AdminFinancialClusterConceptResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Asociar un concepto financiero a un cluster",
)
async def post_admin_financial_cluster_concept(
    payload: AdminFinancialClusterConceptWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _create_financial_record("cluster-concepts", payload, uow, authenticated)


@router.put(
    "/financial-catalog/cluster-concepts/{record_id}",
    response_model=AdminFinancialClusterConceptResponse,
    summary="Actualizar un concepto asociado a un cluster",
)
async def put_admin_financial_cluster_concept(
    record_id: UUID,
    payload: AdminFinancialClusterConceptWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _update_financial_record(
        "cluster-concepts", record_id, payload, uow, authenticated
    )


@router.post(
    "/financial-catalog/magnitudes",
    response_model=AdminFinancialMagnitudeResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear una magnitud derivada con fórmula compilada",
)
async def post_admin_financial_magnitude(
    payload: AdminFinancialMagnitudeWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _create_financial_record("magnitudes", payload, uow, authenticated)


@router.put(
    "/financial-catalog/magnitudes/{record_id}",
    response_model=AdminFinancialMagnitudeResponse,
    summary="Actualizar una magnitud derivada compilada",
)
async def put_admin_financial_magnitude(
    record_id: UUID,
    payload: AdminFinancialMagnitudeWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _update_financial_record("magnitudes", record_id, payload, uow, authenticated)


@router.post(
    "/financial-catalog/indicators",
    response_model=AdminFinancialIndicatorResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un indicador con fórmula compilada",
)
async def post_admin_financial_indicator(
    payload: AdminFinancialIndicatorWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _create_financial_record("indicators", payload, uow, authenticated)


@router.put(
    "/financial-catalog/indicators/{record_id}",
    response_model=AdminFinancialIndicatorResponse,
    summary="Actualizar un indicador compilado",
)
async def put_admin_financial_indicator(
    record_id: UUID,
    payload: AdminFinancialIndicatorWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _update_financial_record("indicators", record_id, payload, uow, authenticated)


@router.post(
    "/financial-catalog/cluster-indicators",
    response_model=AdminFinancialClusterIndicatorResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Asociar un indicador a un cluster",
)
async def post_admin_financial_cluster_indicator(
    payload: AdminFinancialClusterIndicatorWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _create_financial_record("cluster-indicators", payload, uow, authenticated)


@router.put(
    "/financial-catalog/cluster-indicators/{record_id}",
    response_model=AdminFinancialClusterIndicatorResponse,
    summary="Actualizar un indicador asociado a un cluster",
)
async def put_admin_financial_cluster_indicator(
    record_id: UUID,
    payload: AdminFinancialClusterIndicatorWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _update_financial_record(
        "cluster-indicators", record_id, payload, uow, authenticated
    )


@router.post(
    "/financial-catalog/benchmarks",
    response_model=AdminFinancialBenchmarkResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un benchmark con percentiles ordenados y procedencia",
)
async def post_admin_financial_benchmark(
    payload: AdminFinancialBenchmarkWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _create_financial_record("benchmarks", payload, uow, authenticated)


@router.put(
    "/financial-catalog/benchmarks/{record_id}",
    response_model=AdminFinancialBenchmarkResponse,
    summary="Actualizar un benchmark",
)
async def put_admin_financial_benchmark(
    record_id: UUID,
    payload: AdminFinancialBenchmarkWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    return await _update_financial_record("benchmarks", record_id, payload, uow, authenticated)


@router.get(
    "/simulation-catalog",
    response_model=AdminSimulationCatalogResponse,
    response_model_exclude_unset=True,
    summary="Consultar escenarios, entradas y resultados de simulación",
)
async def get_admin_simulation_catalog(
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, Any]:
    return await list_admin_simulation_catalog(uow.session)


@router.get(
    "/tutorials",
    response_model=AdminTutorialCatalogResponse,
    summary="Consultar la biblioteca administrativa de tutoriales",
)
async def get_admin_tutorials(
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, Any]:
    return await list_admin_tutorial_catalog(uow.session)


@router.get(
    "/operations-audit",
    summary="Consultar incidencias, actividad y auditoría",
    response_model=AdminOperationsAuditResponse,
)
async def get_admin_operations_audit(
    uow: Uow,
    _access: AdminAccessRequired,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
    tab: Annotated[Literal["incidents", "logs", "audits"] | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    status_filter: Annotated[str | None, Query(alias="status", max_length=80)] = None,
    secondary: Annotated[str | None, Query(max_length=120)] = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 100,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
) -> dict[str, object]:
    if date_from and date_to and date_from > date_to:
        raise BadRequestError(
            "INVALID_DATE_RANGE", "La fecha inicial no puede ser posterior a la final."
        )
    return await list_admin_operations(
        uow.session,
        offset=offset,
        tab=tab,
        query=q,
        status=status_filter,
        secondary=secondary,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        cursor=cursor,
    )


@router.get(
    "/security-alerts",
    summary="Consultar alertas derivadas de eventos de autenticación",
    response_model=AdminSecurityAlertsResponse,
)
async def get_admin_security_alerts(
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, object]:
    return await list_admin_security_alerts(uow.session)


@router.post(
    "/operations-audit/incidents/{incident_id}/resolve",
    summary="Resolver una incidencia administrativa",
    response_model=AdminOperationalIncidentResponse,
)
async def post_resolve_admin_incident(
    incident_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await resolve_admin_incident(
        uow.session,
        incident_id,
        actor_id=authenticated.user_id,
    )
    await uow.commit()
    return result


@router.get(
    "/tutorials/{tutorial_id}",
    response_model=AdminTutorialResponse,
    summary="Consultar un tutorial administrativo",
)
async def get_admin_tutorial_by_id(
    tutorial_id: UUID,
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, Any]:
    return await get_admin_tutorial(uow.session, tutorial_id)


@router.post(
    "/tutorials",
    response_model=AdminTutorialResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un tutorial como borrador o publicación",
)
async def post_admin_tutorial(
    payload: AdminTutorialWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await create_admin_tutorial(uow.session, payload, actor_id=authenticated.user_id)
    await uow.commit()
    return result


@router.put(
    "/tutorials/{tutorial_id}",
    response_model=AdminTutorialResponse,
    summary="Actualizar o cambiar la publicación de un tutorial",
)
async def put_admin_tutorial(
    tutorial_id: UUID,
    payload: AdminTutorialWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await update_admin_tutorial(
        uow.session, tutorial_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.delete(
    "/tutorials/{tutorial_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar un tutorial y auditar la baja",
)
async def delete_admin_tutorial_by_id(
    tutorial_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> Response:
    await delete_admin_tutorial(uow.session, tutorial_id, actor_id=authenticated.user_id)
    await uow.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/communications",
    response_model=list[AdminCommunicationResponse],
    summary="Consultar las comunicaciones administrativas",
)
async def get_admin_communications(uow: Uow, _access: AdminAccessRequired) -> list[dict[str, Any]]:
    return await list_admin_communications(uow.session)


@router.post(
    "/communications",
    response_model=AdminCommunicationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear una comunicación en borrador",
)
async def post_admin_communication(
    payload: AdminCommunicationWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await create_admin_communication(uow.session, payload, actor_id=authenticated.user_id)
    await uow.commit()
    return result


@router.put(
    "/communications/{communication_id}",
    response_model=AdminCommunicationResponse,
    summary="Editar una comunicación en borrador",
)
async def put_admin_communication(
    communication_id: UUID,
    payload: AdminCommunicationWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await update_admin_communication(
        uow.session, communication_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.post(
    "/communications/{communication_id}/{action}",
    response_model=AdminCommunicationResponse,
    summary="Publicar (y enviar) o archivar una comunicación",
)
async def post_admin_communication_state(
    communication_id: UUID,
    action: Literal["publish", "archive"],
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await change_admin_communication_state(
        uow.session,
        communication_id,
        target="PUBLICADA" if action == "publish" else "ARCHIVADA",
        actor_id=authenticated.user_id,
    )
    await uow.commit()
    return result


@router.post(
    "/simulation-catalog/scenarios",
    response_model=AdminSimulationScenarioResponse,
    response_model_exclude_unset=True,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un escenario de simulación como borrador",
)
async def post_admin_simulation_scenario(
    payload: AdminSimulationScenarioWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await create_admin_simulation_scenario(
        uow.session, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.put(
    "/simulation-catalog/scenarios/{scenario_id}",
    response_model=AdminSimulationScenarioResponse,
    response_model_exclude_unset=True,
)
async def put_admin_simulation_scenario(
    scenario_id: UUID,
    payload: AdminSimulationScenarioWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await update_admin_simulation_scenario(
        uow.session, scenario_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.post(
    "/simulation-catalog/variables",
    response_model=AdminSimulationVariableResponse,
    response_model_exclude_unset=True,
    status_code=status.HTTP_201_CREATED,
    summary="Crear una variable de entrada de simulación",
)
async def post_admin_simulation_variable(
    payload: AdminSimulationVariableWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await create_admin_simulation_variable(
        uow.session, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.put(
    "/simulation-catalog/variables/{variable_id}",
    response_model=AdminSimulationVariableResponse,
    response_model_exclude_unset=True,
)
async def put_admin_simulation_variable(
    variable_id: UUID,
    payload: AdminSimulationVariableWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await update_admin_simulation_variable(
        uow.session, variable_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.post(
    "/simulation-catalog/results",
    response_model=AdminSimulationResultResponse,
    response_model_exclude_unset=True,
    status_code=status.HTTP_201_CREATED,
    summary="Crear un resultado de simulación con fórmula validada por el servidor",
)
async def post_admin_simulation_result(
    payload: AdminSimulationResultWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await create_admin_simulation_result(
        uow.session, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.put(
    "/simulation-catalog/results/{result_id}",
    response_model=AdminSimulationResultResponse,
    response_model_exclude_unset=True,
)
async def put_admin_simulation_result(
    result_id: UUID,
    payload: AdminSimulationResultWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, Any]:
    result = await update_admin_simulation_result(
        uow.session, result_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.get(
    "/normative-catalog",
    response_model=AdminNormativeCatalogResponse,
    summary="Consultar normas, obligaciones y parámetros",
)
async def get_admin_normative_catalog(
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, object]:
    return await list_admin_normative_catalog(uow.session)


@router.post(
    "/normative-catalog/norms",
    response_model=AdminNormativeNormResponse,
    response_model_exclude_unset=True,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una norma legal",
)
async def post_admin_normative_norm(
    payload: AdminNormativeNormWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await create_admin_normative_norm(uow.session, payload, actor_id=authenticated.user_id)
    await uow.commit()
    return result


@router.put(
    "/normative-catalog/norms/{norm_id}",
    response_model=AdminNormativeNormResponse,
    response_model_exclude_unset=True,
    summary="Actualizar una norma legal",
)
async def put_admin_normative_norm(
    norm_id: UUID,
    payload: AdminNormativeNormWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await update_admin_normative_norm(
        uow.session, norm_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.post(
    "/normative-catalog/obligations",
    response_model=AdminNormativeObligationResponse,
    response_model_exclude_unset=True,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una obligación",
)
async def post_admin_normative_obligation(
    payload: AdminNormativeObligationWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await create_admin_normative_obligation(
        uow.session, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.put(
    "/normative-catalog/obligations/{obligation_id}",
    response_model=AdminNormativeObligationResponse,
    response_model_exclude_unset=True,
    summary="Actualizar una obligación",
)
async def put_admin_normative_obligation(
    obligation_id: UUID,
    payload: AdminNormativeObligationWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await update_admin_normative_obligation(
        uow.session, obligation_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.post(
    "/normative-catalog/rules",
    response_model=AdminNormativeRuleResponse,
    response_model_exclude_unset=True,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una regla con vigencia futura",
)
async def post_admin_normative_rule(
    payload: AdminNormativeRuleWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await create_admin_normative_rule(uow.session, payload, actor_id=authenticated.user_id)
    await uow.commit()
    return result


@router.put(
    "/normative-catalog/rules/{rule_id}",
    response_model=AdminNormativeRuleResponse,
    response_model_exclude_unset=True,
    summary="Crear una nueva versión de regla",
)
async def put_admin_normative_rule(
    rule_id: UUID,
    payload: AdminNormativeRuleWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await update_admin_normative_rule(
        uow.session, rule_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.post(
    "/normative-catalog/rules/{rule_id}/submit-review",
    response_model=AdminNormativeRuleResponse,
    response_model_exclude_unset=True,
    summary="Enviar un borrador de regla a revisión",
)
async def post_admin_normative_rule_review_request(
    rule_id: UUID,
    payload: AdminNormativeRuleReviewRequest,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await submit_admin_normative_rule_for_review(
        uow.session, rule_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.post(
    "/normative-catalog/rules/{rule_id}/review",
    response_model=AdminNormativeRuleResponse,
    response_model_exclude_unset=True,
    summary="Aprobar una revisión de regla o devolverla a borrador",
)
async def post_admin_normative_rule_review(
    rule_id: UUID,
    payload: AdminNormativeRuleReviewWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await review_admin_normative_rule(
        uow.session, rule_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.post(
    "/normative-catalog/rules/{rule_id}/publish",
    response_model=AdminNormativeRuleResponse,
    response_model_exclude_unset=True,
    summary="Publicar una regla revisada con su vigencia",
)
async def post_admin_normative_rule_publish(
    rule_id: UUID,
    payload: AdminNormativeRulePublish,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await publish_admin_normative_rule(
        uow.session, rule_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.post(
    "/normative-catalog/parameters",
    response_model=AdminNormativeParameterResponse,
    response_model_exclude_unset=True,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una versión futura de parámetro",
)
async def post_admin_normative_parameter(
    payload: AdminNormativeParameterWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await create_admin_normative_parameter(
        uow.session, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.put(
    "/normative-catalog/parameters/{param_id}",
    response_model=AdminNormativeParameterResponse,
    response_model_exclude_unset=True,
    summary="Crear una nueva versión de parámetro",
)
async def put_admin_normative_parameter(
    param_id: UUID,
    payload: AdminNormativeParameterWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await update_admin_normative_parameter(
        uow.session, param_id, payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result


@router.get(
    "/plans",
    response_model=AdminPlansCatalogResponse,
    summary="Consultar planes, módulos y uso administrativo",
)
async def get_admin_plans(
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, object]:
    return await list_admin_plans(uow.session)


@router.post(
    "/plans",
    status_code=status.HTTP_201_CREATED,
    response_model=AdminPlanResponse,
    summary="Crear un plan con sus módulos y límites",
)
async def post_admin_plan(
    payload: AdminPlanWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await create_admin_plan(uow.session, payload, actor_id=authenticated.user_id)
    await uow.commit()
    return result


@router.put(
    "/plans/{plan_id}",
    response_model=AdminPlanResponse,
    summary="Actualizar un plan y su agregado",
)
async def put_admin_plan(
    plan_id: UUID,
    payload: AdminPlanWrite,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> dict[str, object]:
    result = await update_admin_plan(
        uow.session,
        plan_id,
        payload,
        actor_id=authenticated.user_id,
    )
    await uow.commit()
    return result


@router.delete("/plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_admin_plan_route(
    plan_id: UUID,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> Response:
    await delete_admin_plan(uow.session, plan_id, actor_id=authenticated.user_id)
    await uow.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/roles/permissions",
    response_model=AdminRolePermissionsResponse,
    summary="Consultar permisos asignados por rol",
)
async def get_role_permissions(
    uow: Uow,
    _access: AdminAccessRequired,
) -> dict[str, object]:
    return await list_role_permissions(uow.session)


@router.get("/me/authorization", response_model=AdminAuthorizationResponse)
async def get_my_admin_authorization(
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminAccessRequired,
) -> AdminAuthorizationResponse:
    authorization = await read_admin_authorization(uow.session, authenticated)
    return AdminAuthorizationResponse(
        permissions=list(authorization.permissions),
        step_up_valid_until=authorization.step_up_valid_until,
    )


@router.post("/step-up", response_model=AdminAuthorizationResponse)
async def admin_step_up(
    payload: MfaCodeRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminAccessRequired,
    _csrf: CsrfProtected,
) -> AdminAuthorizationResponse:
    try:
        await perform_admin_step_up(
            uow.session,
            authenticated,
            payload.code,
            request.app.state.settings,
        )
    except (ForbiddenError, RateLimitedError) as exc:
        if exc.code in {"ADMIN_STEP_UP_INVALID", "ADMIN_STEP_UP_LOCKED"}:
            await uow.commit()
        raise
    await uow.commit()
    authorization = await read_admin_authorization(uow.session, authenticated)
    return AdminAuthorizationResponse(
        permissions=list(authorization.permissions),
        step_up_valid_until=authorization.step_up_valid_until,
    )


@router.get("/management/users", response_model=AdminManagedUsersPage)
async def get_managed_users(
    uow: Uow,
    _access: AdminAccessRequired,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 50,
    q: Annotated[str | None, Query(max_length=120)] = None,
    estado: Annotated[AccountState | None, Query()] = None,
    sin_empresa: bool = False,
) -> AdminManagedUsersPage:
    return await list_managed_users(
        uow.session,
        page=page,
        page_size=page_size,
        search=q,
        state=estado,
        without_company=sin_empresa,
    )


@router.get("/management/companies", response_model=AdminManagedCompaniesPage)
async def get_managed_companies(
    uow: Uow,
    _access: AdminAccessRequired,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 50,
    q: Annotated[str | None, Query(max_length=120)] = None,
    estado: Annotated[CompanyState | None, Query()] = None,
) -> AdminManagedCompaniesPage:
    return await list_managed_companies(
        uow.session,
        page=page,
        page_size=page_size,
        search=q,
        state=estado,
    )


@router.get("/management/collaborators", response_model=AdminManagedCollaboratorsPage)
async def get_managed_collaborators(
    uow: Uow,
    _access: AdminAccessRequired,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 50,
    q: Annotated[str | None, Query(max_length=120)] = None,
    estado_cuenta: Annotated[AccountState | None, Query()] = None,
    estado_perfil: Annotated[CollaboratorState | None, Query()] = None,
) -> AdminManagedCollaboratorsPage:
    return await list_managed_collaborators(
        uow.session,
        page=page,
        page_size=page_size,
        search=q,
        account_state=estado_cuenta,
        profile_state=estado_perfil,
    )


@router.get("/applications", response_model=AdminApplicationsPage)
async def get_admin_applications(
    uow: Uow,
    _access: AdminAccessRequired,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 50,
    q: Annotated[str | None, Query(max_length=120)] = None,
    estado: Annotated[ApplicationState | None, Query()] = None,
    orden: Annotated[ApplicationListOrder, Query()] = "prioridad",
) -> AdminApplicationsPage:
    return await list_admin_applications(
        uow.session,
        page=page,
        page_size=page_size,
        search=q,
        state=estado,
        order=orden,
    )


@router.get("/applications/{application_id}", response_model=AdminApplicationDetail)
async def get_admin_application_detail(
    application_id: UUID,
    uow: Uow,
    _access: AdminAccessRequired,
) -> AdminApplicationDetail:
    return await get_admin_application(uow.session, application_id)


@router.get("/applications/{application_id}/files/{kind}")
async def download_admin_application_file(
    application_id: UUID,
    kind: ApplicationFileKind,
    request: Request,
    uow: Uow,
    _access: AdminAccessRequired,
) -> Response:
    file = await get_admin_application_file(uow.session, application_id, kind)
    storage: PrivateObjectStorage = request.app.state.professional_application_storage
    try:
        content = await storage.get(file.storage_key, max_bytes=file.size_bytes)
    except Exception as exc:
        logger.error(
            "No se pudo leer un archivo privado de postulación",
            extra={"application_id": str(application_id), "file_type": kind},
            exc_info=exc,
        )
        raise ServiceUnavailableError(
            "PROFESSIONAL_APPLICATION_FILE_UNAVAILABLE",
            "El archivo no está disponible; vuelve a intentarlo más tarde.",
        ) from exc
    fallback_filename = file.nombre.encode("ascii", "replace").decode("ascii")
    fallback_filename = fallback_filename.replace("\\", "_").replace('"', "_")
    return Response(
        content=content,
        media_type=file.content_type,
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": (
                f'attachment; filename="{fallback_filename}"; '
                f"filename*=UTF-8''{quote(file.nombre, safe='')}"
            ),
        },
    )


@router.post(
    "/applications/{application_id}/review",
    response_model=AdminApplicationReviewResponse,
)
async def post_admin_application_review(
    application_id: UUID,
    payload: AdminApplicationReviewRequest,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> AdminApplicationReviewResponse:
    email_adapter = getattr(request.app.state, "email_adapter", None)
    settings = request.app.state.settings
    if email_adapter is None and settings.environment == "local":
        email_adapter = LocalFileEmailAdapter(settings)
    if payload.estado == "APROBADA" and email_adapter is None:
        raise ServiceUnavailableError(
            "EMAIL_DELIVERY_NOT_CONFIGURED",
            "El envío del enlace de activación no está configurado.",
        )

    application = await get_admin_application(uow.session, application_id)
    result = await review_professional_application(
        uow.session,
        application_id,
        actor_id=authenticated.user_id,
        target_status=payload.estado,
        reason=payload.motivo_rechazo,
        review_evidence=payload.evidencia_revision,
        activation_ttl_minutes=settings.collaborator_activation_ttl_minutes,
    )
    if result.activation is not None:
        if email_adapter is None:
            raise ServiceUnavailableError(
                "EMAIL_DELIVERY_NOT_CONFIGURED",
                "El envío del enlace de activación no está configurado.",
            )
        try:
            await email_adapter.send_collaborator_activation(
                email=result.activation.email,
                token=result.activation.token,
            )
        except Exception as exc:
            logger.error(
                "No se pudo entregar el enlace de activación de colaborador",
                extra={"application_id": str(application_id)},
                exc_info=exc,
            )
            raise ServiceUnavailableError(
                "COLLABORATOR_ACTIVATION_EMAIL_FAILED",
                "No se pudo enviar el enlace de activación; la revisión no se guardó.",
            ) from exc

    decision_notice_delivery = "NOT_APPLICABLE"
    if (
        result.estado == "RECHAZADA"
        and email_adapter is not None
        and payload.motivo_rechazo is not None
    ):
        try:
            await email_adapter.send_notification_once(
                email=application.correo,
                title="Resultado de tu postulación a SAFE",
                message=(
                    "Tu postulación profesional a SAFE fue revisada y no fue aprobada.\n\n"
                    f"Motivo registrado: {payload.motivo_rechazo.strip()}\n\n"
                    "Si consideras que hay un error, comunícate con el equipo de SAFE."
                ),
                idempotency_key=f"postulacion:{application_id}:RECHAZADA",
            )
            decision_notice_delivery = (
                "SMTP_REQUESTED" if settings.effective_email_backend == "smtp" else "LOCAL_SINK"
            )
        except Exception as exc:
            logger.warning(
                "La decisión de postulación se guardará sin confirmar el aviso",
                extra={"application_id": str(application_id)},
                exc_info=exc,
            )
            decision_notice_delivery = "NOT_AVAILABLE"

    await uow.commit()
    return AdminApplicationReviewResponse(
        id=result.application_id,
        estado=result.estado,
        reviewed_at=result.reviewed_at,
        activation_delivery=(
            "NOT_APPLICABLE"
            if result.activation is None
            else "SMTP_REQUESTED"
            if settings.effective_email_backend == "smtp"
            else "LOCAL_SINK"
        ),
        decision_notice_delivery=decision_notice_delivery,
    )


@router.post(
    "/applications/{application_id}/activation/resend",
    response_model=AdminApplicationActivationResendResponse,
)
async def post_admin_application_activation_resend(
    application_id: UUID,
    request: Request,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> AdminApplicationActivationResendResponse:
    settings = request.app.state.settings
    email_adapter = getattr(request.app.state, "email_adapter", None)
    if email_adapter is None and settings.environment == "local":
        email_adapter = LocalFileEmailAdapter(settings)
    if email_adapter is None:
        raise ServiceUnavailableError(
            "EMAIL_DELIVERY_NOT_CONFIGURED",
            "No hay un canal disponible para generar el enlace de activación.",
        )

    activation = await resend_collaborator_activation(
        uow.session,
        application_id,
        actor_id=authenticated.user_id,
        activation_ttl_minutes=settings.collaborator_activation_ttl_minutes,
    )
    try:
        await email_adapter.send_collaborator_activation(
            email=activation.email,
            token=activation.token,
        )
    except Exception as exc:
        logger.error(
            "No se pudo preparar el nuevo enlace de activación de colaborador",
            extra={"application_id": str(application_id)},
            exc_info=exc,
        )
        raise ServiceUnavailableError(
            "COLLABORATOR_ACTIVATION_EMAIL_FAILED",
            "No se pudo preparar el nuevo enlace; el cambio no se guardó.",
        ) from exc

    await uow.commit()
    return AdminApplicationActivationResendResponse(
        id=application_id,
        activation_delivery=(
            "SMTP_REQUESTED" if settings.effective_email_backend == "smtp" else "LOCAL_SINK"
        ),
    )


@router.patch(
    "/management/users/{user_id}/state",
    response_model=AdminManagedUserStateResponse,
)
async def patch_managed_user_state(
    user_id: UUID,
    payload: AdminManagedUserStatePatch,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> AdminManagedUserStateResponse:
    result = await update_managed_user_state(
        uow.session,
        user_id=user_id,
        next_state=payload.estado,
        actor_id=authenticated.user_id,
    )
    await uow.commit()
    return result


@router.get(
    "/deletion-requests",
    response_model=AdminDeletionRequestsPage,
    summary="Consultar solicitudes de eliminación de cuenta",
)
async def get_deletion_requests(
    uow: Uow,
    _access: AdminAccessRequired,
    page: Annotated[int, Query(ge=1, le=10_000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 50,
    q: Annotated[str | None, Query(max_length=120)] = None,
    estado: Annotated[DeletionRequestState | None, Query()] = None,
) -> AdminDeletionRequestsPage:
    return await list_deletion_requests(
        uow.session, page=page, page_size=page_size, state=estado, search=q
    )


@router.post(
    "/deletion-requests/{request_id}/resolve",
    response_model=DeletionRequestView,
    summary="Resolver una solicitud de eliminación sin borrar datos",
)
async def post_resolve_deletion_request(
    request_id: UUID,
    payload: DeletionRequestResolve,
    uow: Uow,
    authenticated: CurrentSession,
    _access: AdminStepUpRequired,
    _csrf: CsrfProtected,
) -> DeletionRequestView:
    result = await resolve_deletion_request(
        uow.session, request_id=request_id, payload=payload, actor_id=authenticated.user_id
    )
    await uow.commit()
    return result
