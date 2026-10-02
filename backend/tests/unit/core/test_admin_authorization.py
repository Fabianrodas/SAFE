from datetime import UTC, datetime, timedelta

import pytest

from app.core.authorization import AdminAccess, require_admin_permissions
from app.core.errors import ForbiddenError

NOW = datetime(2026, 10, 2, 12, 0, tzinfo=UTC)


def access(
    *,
    role: str = "ADMIN",
    mfa_enabled: bool = True,
    permissions: frozenset[str] = frozenset({"ADMIN_ACCESS"}),
    step_up_at: datetime | None = None,
) -> AdminAccess:
    return AdminAccess(
        role=role,
        mfa_enabled=mfa_enabled,
        permissions=permissions,
        step_up_at=step_up_at,
    )


def test_admin_access_requires_admin_role_and_mfa() -> None:
    with pytest.raises(ForbiddenError) as denied_role:
        require_admin_permissions(access(role="EMPRESA"), {"ADMIN_ACCESS"}, now=NOW)
    assert denied_role.value.code == "ADMIN_REQUIRED"

    with pytest.raises(ForbiddenError) as denied_mfa:
        require_admin_permissions(access(mfa_enabled=False), {"ADMIN_ACCESS"}, now=NOW)
    assert denied_mfa.value.code == "ADMIN_MFA_REQUIRED"


def test_admin_access_requires_each_requested_permission() -> None:
    with pytest.raises(ForbiddenError) as denied:
        require_admin_permissions(access(), {"ADMIN_ACCESS", "ADMIN_USERS_WRITE"}, now=NOW)
    assert denied.value.code == "ADMIN_PERMISSION_REQUIRED"

    with pytest.raises(ForbiddenError) as empty_requirement:
        require_admin_permissions(access(), set(), now=NOW)
    assert empty_requirement.value.code == "ADMIN_PERMISSION_REQUIRED"


def test_sensitive_admin_access_requires_fresh_step_up() -> None:
    with pytest.raises(ForbiddenError) as absent:
        require_admin_permissions(access(), {"ADMIN_ACCESS"}, step_up=True, now=NOW)
    assert absent.value.code == "ADMIN_STEP_UP_REQUIRED"

    require_admin_permissions(
        access(step_up_at=NOW - timedelta(minutes=4, seconds=59)),
        {"ADMIN_ACCESS"},
        step_up=True,
        now=NOW,
    )

    with pytest.raises(ForbiddenError) as expired:
        require_admin_permissions(
            access(step_up_at=NOW - timedelta(minutes=5, seconds=1)),
            {"ADMIN_ACCESS"},
            step_up=True,
            now=NOW,
        )
    assert expired.value.code == "ADMIN_STEP_UP_REQUIRED"

    require_admin_permissions(
        access(step_up_at=NOW - timedelta(minutes=5)),
        {"ADMIN_ACCESS"},
        step_up=True,
        now=NOW,
    )
