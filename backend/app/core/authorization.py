"""Políticas puras de autorización para acciones administrativas."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from app.core.errors import ForbiddenError

ADMIN_STEP_UP_TTL = timedelta(minutes=5)


@dataclass(frozen=True)
class AdminAccess:
    """Estado de autorización cargado desde la base de datos para una solicitud."""

    role: str
    mfa_enabled: bool
    permissions: frozenset[str]
    step_up_at: datetime | None = None


def require_admin_permissions(
    access: AdminAccess,
    required_permissions: set[str] | frozenset[str],
    *,
    step_up: bool = False,
    now: datetime | None = None,
) -> None:
    """Exige rol, MFA y todos los permisos indicados; deniega por defecto."""
    if access.role != "ADMIN":
        raise ForbiddenError("ADMIN_REQUIRED", "Esta acción requiere una cuenta administradora.")
    if not access.mfa_enabled:
        raise ForbiddenError("ADMIN_MFA_REQUIRED", "Activa MFA para acceder a administración.")
    if not required_permissions or not required_permissions.issubset(access.permissions):
        raise ForbiddenError("ADMIN_PERMISSION_REQUIRED", "No tienes permiso para esta acción.")
    if step_up:
        instant = now or datetime.now(UTC)
        step_up_at = access.step_up_at
        if (
            step_up_at is None
            or step_up_at.tzinfo is None
            or step_up_at < instant - ADMIN_STEP_UP_TTL
            or step_up_at > instant
        ):
            raise ForbiddenError(
                "ADMIN_STEP_UP_REQUIRED",
                "Confirma tu identidad con un nuevo código de autenticación.",
            )
