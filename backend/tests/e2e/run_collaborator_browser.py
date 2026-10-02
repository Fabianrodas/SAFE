"""Run real collaborator browser tests with isolated local fixtures and cleanup.

From backend: python -m tests.e2e.run_collaborator_browser [--all] [--production]
Requires migrated safe_dev and installed frontend/Chrome dependencies.
Never prints passwords, activation links or the database URL.
"""

import argparse
import asyncio
import os
import shutil
import subprocess
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import Settings
from app.modules.professional_applications.lifecycle import review_professional_application
from tests.integration.api.test_collaborator_activation import (
    _cleanup as cleanup_activation,
)
from tests.integration.api.test_collaborator_activation import _create_actor, _create_application
from tests.integration.api.test_collaborator_profile import _PASSWORD, _cleanup, _create_identity


def plan_browser_commands(npm: str, *, all_tests: bool, production: bool) -> list[list[str]]:
    test_command = [npm, "run", "test:e2e"]
    if not all_tests:
        test_command += [
            "--",
            "e2e/collaborator-profile.spec.ts",
            "e2e/collaborator-activation.spec.ts",
            "e2e/collaborator-services.spec.ts",
        ]
    return ([[npm, "run", "build"]] if production else []) + [test_command]


async def run(*, all_tests: bool, production: bool = False) -> int:
    settings = Settings()
    if settings.environment != "local":
        raise RuntimeError("Browser fixtures require the local environment.")
    engine = create_async_engine(settings.async_database_url())
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with factory() as session:
            if await session.scalar(text("SELECT current_database()")) != "safe_dev":
                raise RuntimeError("Browser fixtures may only use safe_dev.")
            user_id = application_id = admin_id = activation_application_id = None
            try:
                user_id, email, application_id = await _create_identity(
                    session, role_code="COLABORADOR", profile=True
                )
                await session.execute(
                    text("UPDATE public.usuario SET nombres='Browser Ada' WHERE usuario_id=:id"),
                    {"id": user_id},
                )
                await session.execute(
                    text(
                        "UPDATE public.colaborador SET cv_url='private/e2e-only-key',"
                        "visible_marketplace=false WHERE usuario_id=:id"
                    ),
                    {"id": user_id},
                )
                admin_id, _ = await _create_actor(session, "ADMIN")
                activation_application_id, activation_email = await _create_application(session)
                review = await review_professional_application(
                    session,
                    activation_application_id,
                    actor_id=admin_id,
                    target_status="APROBADA",
                    reason=None,
                    activation_ttl_minutes=60,
                )
                if review.activation is None:
                    raise RuntimeError("Activation fixture was not provisioned.")
                await session.commit()
                environment = os.environ.copy()
                environment.update(
                    SAFE_E2E_COLLABORATOR_EMAIL=email,
                    SAFE_E2E_COLLABORATOR_PASSWORD=_PASSWORD,
                    SAFE_E2E_ACTIVATION_EMAIL=activation_email,
                    SAFE_E2E_ACTIVATION_TOKEN=review.activation.token,
                    SAFE_PLAYWRIGHT_PRODUCTION="1" if production else "0",
                )
                npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
                if not npm:
                    raise RuntimeError("npm is required for browser tests.")
                for command in plan_browser_commands(
                    npm, all_tests=all_tests, production=production
                ):
                    completed = await asyncio.to_thread(
                        subprocess.run,  # noqa: S603 - fixed npm commands, no shell interpolation
                        command,
                        cwd=Path(__file__).resolve().parents[3] / "frontend",
                        env=environment,
                        check=False,
                    )
                    if completed.returncode != 0:
                        return completed.returncode
                return 0
            finally:
                await session.rollback()
                if activation_application_id is not None and admin_id is not None:
                    await cleanup_activation(
                        session,
                        application_id=activation_application_id,
                        actor_ids=[admin_id],
                    )
                if user_id is not None and application_id is not None:
                    await _cleanup(session, user_ids=[user_id], application_ids=[application_id])
                print("Disposable collaborator fixtures cleaned.")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--all", action="store_true", help="Run the entire Playwright suite.")
    parser.add_argument(
        "--production", action="store_true", help="Build fresh assets and test Vite preview."
    )
    arguments = parser.parse_args()
    raise SystemExit(asyncio.run(run(all_tests=arguments.all, production=arguments.production)))
