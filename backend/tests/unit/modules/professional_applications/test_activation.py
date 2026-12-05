from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import UUID

import pytest

from app.core.errors import ConflictError
from app.modules.professional_applications.lifecycle import resend_collaborator_activation

APPLICATION_ID = UUID("00000000-0000-4000-8000-000000000018")
ADMIN_ID = UUID("00000000-0000-4000-8000-000000000019")
USER_ID = UUID("00000000-0000-4000-8000-000000000020")


def _row_result(row):
    return SimpleNamespace(mappings=lambda: SimpleNamespace(one_or_none=lambda: row))


@pytest.mark.asyncio
async def test_reenvio_revoca_los_tokens_anteriores_y_emite_un_token_nuevo() -> None:
    session = AsyncMock()
    session.scalar.return_value = True
    session.execute.side_effect = [
        _row_result({"usuario_id": USER_ID, "correo": "profesional@safe.ec"}),
        _row_result(None),
        _row_result(None),
        _row_result(None),
    ]

    activation = await resend_collaborator_activation(
        session,
        APPLICATION_ID,
        actor_id=ADMIN_ID,
        activation_ttl_minutes=60,
    )

    assert activation.email == "profesional@safe.ec"
    assert activation.token
    assert session.execute.await_count == 4
    assert "UPDATE public.token_usuario" in str(session.execute.await_args_list[1].args[0])
    assert session.execute.await_args_list[1].args[1] == {"user_id": USER_ID}
    assert "INSERT INTO public.token_usuario" in str(session.execute.await_args_list[2].args[0])
    assert session.execute.await_args_list[2].args[1]["ttl_minutes"] == 60


@pytest.mark.asyncio
async def test_no_reenvia_si_el_colaborador_ya_esta_activo() -> None:
    session = AsyncMock()
    session.scalar.return_value = True
    session.execute.return_value = _row_result(None)

    with pytest.raises(ConflictError, match="activación"):
        await resend_collaborator_activation(
            session,
            APPLICATION_ID,
            actor_id=ADMIN_ID,
            activation_ttl_minutes=60,
        )

    assert session.execute.await_count == 1
